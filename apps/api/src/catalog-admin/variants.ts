import type { Request, Response } from "express";
import {
  addBlankReceived,
  clearOtherDefaults,
  createProductVariant,
  createVariantOptionValue,
  deleteVariant,
  deleteVariantOptionValues,
  getProductByID,
  getProductVariant,
  listGarmentBlanks,
  listProductVariantKeys,
  setVariantCombination,
  setVariantPrice,
  setVariantStock,
  updateVariant,
  upsertProductOption,
  upsertProductOptionValue,
} from "../db/gen";
import {
  CHECK_VIOLATION,
  FOREIGN_KEY_VIOLATION,
  pgCode,
  pgConstraint,
  UNIQUE_VIOLATION,
  withTx,
  type Queryable,
} from "../db/pool";
import type { Deps } from "../deps";
import { pathUuid } from "../http/params";
import { fail, internal, ok, validationFailed } from "../http/response";
import type { Group } from "../http/router";
import { parseBody } from "../http/validate";
import {
  GenerateVariantsBodySchema,
  SetPriceBodySchema,
  SetStockBodySchema,
  type VariantProperty,
} from "@repo/types";
import { generateSku } from "../lib/text";
import { noteBlankPurchase } from "./blank-purchases";
import { CreateVariantBody, UpdateVariantBody } from "./schemas";

// Port of internal/handlers/variant/admin (and the transactions it ran
// through internal/repository/variant.go).

/** Unique constraints on product_variants (migrations/000006). */
const UNIQUE_COMBINATION = "uq_variant_combination";
const UNIQUE_DEFAULT_VARIANT = "unique_default_product_variant";
/** product_variants.blank_id's foreign key (migrations/000038). */
const BLANK_FK = "product_variants_blank_id_fkey";

/** The :productID and :variantID path parameters, or null after a 400. */
function variantIds(req: Request, res: Response) {
  const productId = pathUuid(
    req,
    res,
    "productID",
    "INVALID_PRODUCT_ID",
    "product ID",
  );
  if (!productId) return null;
  const variantId = pathUuid(
    req,
    res,
    "variantID",
    "INVALID_VARIANT_ID",
    "variant ID",
  );
  if (!variantId) return null;
  return { productId, variantId };
}

/**
 * An offer's optional end. Without an offer there is nothing to expire, so
 * the end is dropped.
 */
const offerExpiry = (offer: number | undefined, ends: string | undefined) =>
  offer === undefined || ends === undefined ? null : ends;

/** Go's sort.Strings: byte-wise (UTF-8) order. */
const byteOrder = (a: string, b: string) =>
  Buffer.compare(Buffer.from(a), Buffer.from(b));

/** Sorted name=value pairs joined by "|"; "" without options. */
export const combinationKey = (props: { name: string; value: string }[]) =>
  props
    .map((p) => `${p.name}=${p.value}`)
    .sort(byteOrder)
    .join("|");

/**
 * A generated variant keeps the blank's colour and size, and the garment
 * name, so two garments can share a colour and size on one product.
 */
function blankProps(
  options: VariantProperty[],
  garment: string | null,
): VariantProperty[] {
  if (
    !garment ||
    options.some((option) => option.name.toLowerCase() === "garment")
  ) {
    return options;
  }
  return [...options, { name: "Garment", value: garment, type: "text" }];
}

/**
 * Ends a transaction early with a response: thrown inside withTx so the
 * transaction rolls back, then sent by the handler.
 */
class Reply {
  constructor(readonly send: () => void) {}
}

/** A variant insert/update failure: the unique indexes are 409s. */
function variantError(req: Request, res: Response, err: unknown, msg: string) {
  if (pgCode(err) === FOREIGN_KEY_VIOLATION && pgConstraint(err) === BLANK_FK) {
    fail(res, 404, "BLANK_NOT_FOUND", "Blank not found");
    return;
  }
  if (pgCode(err) === UNIQUE_VIOLATION) {
    switch (pgConstraint(err)) {
      case UNIQUE_COMBINATION:
        fail(
          res,
          409,
          "VARIANT_ALREADY_EXISTS",
          "Variant with this combination already exists",
        );
        return;
      case UNIQUE_DEFAULT_VARIANT:
        fail(
          res,
          409,
          "DEFAULT_VARIANT_EXISTS",
          "This product already has a default variant",
        );
        return;
    }
  }
  internal(req, res, msg, err);
}

/** Runs a variant write, rethrowing its failure as the response it maps to. */
async function variantWrite<T>(
  req: Request,
  res: Response,
  msg: string,
  write: () => Promise<T>,
): Promise<T> {
  try {
    return await write();
  } catch (err) {
    throw new Reply(() => variantError(req, res, err, msg));
  }
}

/** Sends a Reply thrown by fn; anything else goes to the error handler. */
async function replying(fn: () => Promise<void>) {
  try {
    await fn();
  } catch (err) {
    if (err instanceof Reply) err.send();
    else throw err;
  }
}

/**
 * Links a variant to its option values, creating the product's options and
 * values it lacks (they are shared by the product's variants).
 */
async function linkOptions(
  tx: Queryable,
  productId: string,
  variantId: string,
  props: { name: string; value: string; type: "text" | "color" }[],
) {
  for (const prop of props) {
    const option = await upsertProductOption(tx, {
      product_id: productId,
      name: prop.name,
      type: prop.type,
    });
    if (!option) throw new Error("upsert product option returned no row");
    const value = await upsertProductOptionValue(tx, {
      option_id: option.id,
      value: prop.value,
    });
    if (!value) throw new Error("upsert option value returned no row");
    await createVariantOptionValue(tx, {
      variant_id: variantId,
      option_value_id: value.id,
    });
  }
}

export function adminVariantRoutes(variants: Group, deps: Deps) {
  const { db } = deps;

  variants.post("", async (req, res) => {
    const productId = pathUuid(
      req,
      res,
      "productID",
      "INVALID_PRODUCT_ID",
      "product ID",
    );
    if (!productId) return;
    const body = parseBody(CreateVariantBody, req, res);
    if (!body) return;

    const props = body.properties ?? [];
    const key = combinationKey(props);

    await replying(async () => {
      const variant = await withTx(db, async (tx) => {
        const product = await getProductByID(tx, productId);
        if (!product)
          throw new Reply(() =>
            fail(res, 404, "PRODUCT_NOT_FOUND", "Product not found"),
          );

        const sku = generateSku(
          product.name,
          props.map((p) => p.value),
        );

        // A new default takes over from the current one.
        if (body.is_default)
          await clearOtherDefaults(tx, {
            product_id: productId,
            keep_id: null,
          });

        // The SKU's random part makes a collision practically impossible; a
        // unique violation aborts the transaction, so it is not retried here.
        const created = await variantWrite(
          req,
          res,
          "failed to create variant",
          () =>
            createProductVariant(tx, {
              product_id: productId,
              sku,
              // With a blank the trigger sets the blank's stock instead.
              stock: body.stock ?? 0,
              blank_id: body.blank_id ?? null,
              images: body.images,
              image_public_ids: body.image_public_ids,
              selling_price: body.selling_price,
              offer_price: body.offer_price ?? null,
              offer_expires_at: offerExpiry(
                body.offer_price,
                body.offer_expires_at,
              ),
              option_combination_key: key,
              is_default: body.is_default,
              is_active: body.is_active,
            }),
        );
        if (!created) throw new Error("create variant returned no row");

        await linkOptions(tx, product.id, created.id, props);
        return created;
      });
      ok(res, 201, "Variant created", variant);
    });
  });

  /**
   * Makes one variant per chosen blank of a garment, each with the blank's
   * colour, size and garment, its stock, its selling price, and the
   * product's images. The blank's purchase cost is not used as the price.
   * A blank the product already has is skipped, so it can be run again
   * after the garment gains a colour. The same colour and size from
   * another garment is kept. Without a default variant the first one made
   * becomes it, so the store lists the product.
   */
  variants.post("/generate", async (req, res) => {
    const productId = pathUuid(
      req,
      res,
      "productID",
      "INVALID_PRODUCT_ID",
      "product ID",
    );
    if (!productId) return;
    const body = parseBody(GenerateVariantsBodySchema, req, res);
    if (!body) return;

    await replying(async () => {
      const result = await withTx(db, async (tx) => {
        const product = await getProductByID(tx, productId);
        if (!product)
          throw new Reply(() =>
            fail(res, 404, "PRODUCT_NOT_FOUND", "Product not found"),
          );
        const blanks = await listGarmentBlanks(tx, body.garment);
        if (blanks.length === 0)
          throw new Reply(() =>
            fail(res, 404, "GARMENT_NOT_FOUND", "No blanks for this garment"),
          );
        const existing = await listProductVariantKeys(tx, productId);
        const taken = new Set(existing.map((v) => v.option_combination_key));
        const linked = new Set(
          existing
            .map((v) => v.blank_id)
            .filter((id): id is string => id != null),
        );
        const priceOf = new Map(
          (body.prices ?? []).map((row) => [row.blank_id, row.selling_price]),
        );
        const known = new Set(blanks.map((blank) => blank.id));
        if (body.prices) {
          if (body.prices.some((row) => !known.has(row.blank_id)))
            throw new Reply(() =>
              validationFailed(res, [
                {
                  code: "INVALID_VALUE",
                  field: "prices",
                  message: "A price names a blank that is not in this garment",
                },
              ]),
            );
        }
        let chosen = blanks;
        if (body.blank_ids) {
          if (body.blank_ids.some((id) => !known.has(id)))
            throw new Reply(() =>
              validationFailed(res, [
                {
                  code: "INVALID_VALUE",
                  field: "blank_ids",
                  message: "A chosen blank is not in this garment",
                },
              ]),
            );
          const want = new Set(body.blank_ids);
          chosen = blanks.filter((blank) => want.has(blank.id));
        }
        let needsDefault = !existing.some((v) => v.is_default);
        let created = 0;
        for (const blank of chosen) {
          if (linked.has(blank.id)) continue;
          const props = blankProps(
            blank.options as VariantProperty[],
            blank.garment,
          );
          const key = combinationKey(props);
          if (taken.has(key)) continue;
          taken.add(key);
          linked.add(blank.id);
          const selling_price = body.prices
            ? (priceOf.get(blank.id) ?? null)
            : (body.selling_price ?? null);
          if (selling_price == null)
            throw new Reply(() =>
              validationFailed(res, [
                {
                  code: "INVALID_VALUE",
                  field: "prices",
                  message: "Give a selling price for every blank",
                },
              ]),
            );
          const row = await variantWrite(
            req,
            res,
            "failed to generate variants",
            () =>
              createProductVariant(tx, {
                product_id: productId,
                sku: generateSku(
                  product.name,
                  props.map((p) => p.value),
                ),
                stock: 0, // the blank's, set by the trigger
                blank_id: blank.id,
                images: product.images.slice(0, 5),
                image_public_ids: product.image_public_ids.slice(0, 5),
                selling_price,
                offer_price: null,
                offer_expires_at: null,
                option_combination_key: key,
                is_default: needsDefault,
                is_active: true,
              }),
          );
          if (!row) throw new Error("create variant returned no row");
          needsDefault = false;
          await linkOptions(tx, productId, row.id, props);
          created++;
        }
        return { created, skipped: chosen.length - created };
      });
      ok(res, 201, "Variants generated", result);
    });
  });

  /**
   * Replaces a variant's images, prices, flags and blank, and its option
   * values when given. Its SKU is fixed at creation, and its stock has its
   * own endpoint.
   * Making it the default takes that from the current default in the same
   * transaction.
   */
  variants.put("/:variantID", async (req, res) => {
    const ids = variantIds(req, res);
    if (!ids) return;
    const body = parseBody(UpdateVariantBody, req, res);
    if (!body) return;

    await replying(async () => {
      const updated = await withTx(db, async (tx) => {
        if (body.is_default) {
          await clearOtherDefaults(tx, {
            product_id: ids.productId,
            keep_id: ids.variantId,
          });
        }
        const row = await variantWrite(
          req,
          res,
          "failed to update variant",
          () =>
            updateVariant(tx, {
              id: ids.variantId,
              product_id: ids.productId,
              blank_id: body.blank_id ?? null,
              images: body.images,
              image_public_ids: body.image_public_ids,
              selling_price: body.selling_price,
              offer_price: body.offer_price ?? null,
              offer_expires_at: offerExpiry(
                body.offer_price,
                body.offer_expires_at,
              ),
              is_default: body.is_default,
              is_active: body.is_active,
            }),
        );
        if (!row)
          throw new Reply(() =>
            fail(res, 404, "VARIANT_NOT_FOUND", "Variant not found"),
          );
        // New option values: the combination key (unique per product, so a
        // clash with another variant is a 409) and the links are replaced.
        if (body.properties) {
          const props = body.properties;
          await variantWrite(req, res, "failed to update variant", () =>
            setVariantCombination(tx, {
              id: row.id,
              product_id: ids.productId,
              option_combination_key: combinationKey(props),
            }),
          );
          await deleteVariantOptionValues(tx, row.id);
          await linkOptions(tx, ids.productId, row.id, props);
          return { ...row, option_combination_key: combinationKey(props) };
        }
        return row;
      });
      ok(res, 200, "Variant updated", updated);
    });
  });

  variants.delete("/:variantID", async (req, res) => {
    const ids = variantIds(req, res);
    if (!ids) return;
    if (
      (await deleteVariant(db, {
        id: ids.variantId,
        product_id: ids.productId,
      })) === 0
    ) {
      fail(res, 404, "VARIANT_NOT_FOUND", "Variant not found");
      return;
    }
    ok(res, 200, "Variant deleted");
  });

  variants.get("/:variantID", async (req, res) => {
    const ids = variantIds(req, res);
    if (!ids) return;
    const variant = await getProductVariant(db, {
      id: ids.variantId,
      product_id: ids.productId,
    });
    if (!variant) {
      fail(res, 404, "VARIANT_NOT_FOUND", "Variant not found");
      return;
    }
    ok(res, 200, "Variant fetched", variant);
  });

  /**
   * Sets a variant's selling price alone, so a table edit can't put back
   * other fields from a stale row. An offer must stay below it.
   */
  variants.put("/:variantID/price", async (req, res) => {
    const ids = variantIds(req, res);
    if (!ids) return;
    const body = parseBody(SetPriceBodySchema, req, res);
    if (!body) return;
    let variant;
    try {
      variant = await setVariantPrice(db, {
        id: ids.variantId,
        product_id: ids.productId,
        selling_price: body.selling_price,
      });
    } catch (err) {
      if (pgCode(err) !== CHECK_VIOLATION) throw err;
      res.status(400).json({
        success: false,
        message: "The price must be above the variant's offer price",
        code: "VALIDATION_FAILED",
        errors: [
          {
            code: "OUT_OF_RANGE",
            field: "selling_price",
            message:
              "Must be above the offer price; change or end the offer first",
          },
        ],
      });
      return;
    }
    if (!variant) {
      fail(res, 404, "VARIANT_NOT_FOUND", "Variant not found");
      return;
    }
    ok(res, 200, "Price updated", variant);
  });

  /**
   * Sets a variant's stock to a counted value (not a delta, so retrying is
   * harmless). On a variant with a blank this counts the blank, for every
   * variant on it.
   */
  variants.put("/:variantID/stock", async (req, res) => {
    const ids = variantIds(req, res);
    if (!ids) return;
    const body = parseBody(SetStockBodySchema, req, res);
    if (!body) return;
    const variant = await withTx(db, async (tx) => {
      const before = await getProductVariant(tx, {
        id: ids.variantId,
        product_id: ids.productId,
      });
      if (!before) return null;
      // A higher count on a blank is stock added. Do this before the
      // write, while the blank still has the old count.
      if (before.blank_id && body.stock > before.stock) {
        await addBlankReceived(tx, {
          id: before.blank_id,
          stock: body.stock,
        });
        await noteBlankPurchase(tx, before.blank_id, body.stock - before.stock);
      }
      return setVariantStock(tx, {
        id: ids.variantId,
        product_id: ids.productId,
        stock: body.stock,
      });
    });
    if (!variant) {
      fail(res, 404, "VARIANT_NOT_FOUND", "Variant not found");
      return;
    }
    ok(res, 200, "Stock updated", variant);
  });
}

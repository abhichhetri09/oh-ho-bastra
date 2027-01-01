import type { Response } from "express";
import {
  BlankBodySchema,
  combinations,
  GarmentBodySchema,
  GarmentSizeGuideBodySchema,
  type BlankBody,
} from "@repo/types";
import { noteBlankPurchase } from "../catalog-admin/blank-purchases";
import {
  createBlank,
  deleteBlank,
  ensureGarment,
  garmentExists,
  getBlank,
  listBlanks,
  listGarmentBlanks,
  listGarments,
  setGarmentSizeGuide,
  updateBlank,
  upsertGarmentBlank,
} from "../db/gen";
import { pgCode, UNIQUE_VIOLATION, withTx } from "../db/pool";
import type { Deps } from "../deps";
import { requireAuth, requireRole } from "../http/middleware";
import { pathUuid } from "../http/params";
import { fail, ok } from "../http/response";
import type { Group } from "../http/router";
import { parseBody } from "../http/validate";

// Blanks, for the admin: plain garments printed to order, whose stock the
// variants linked to them share (migrations/000038). A shop has a few dozen
// at most, so the list is one page.

/** A name another blank has (ignoring case): a 409 on the field. */
function duplicateName(res: Response, name: string) {
  res.status(409).json({
    success: false,
    message: "Another blank has this name",
    code: "BLANK_ALREADY_EXISTS",
    errors: [
      {
        code: "DUPLICATE_ITEM",
        field: "name",
        message: `${name} is already a blank's name`,
      },
    ],
  });
}

const notFound = (res: Response) =>
  fail(res, 404, "BLANK_NOT_FOUND", "Blank not found");

export function adminBlankRoutes(api: Group, deps: Deps) {
  const { db, cfg } = deps;
  const admin = api.group(
    "/admin/blanks",
    requireAuth(cfg),
    requireRole("admin"),
  );

  /**
   * Whether a blank can be in its garment: one without options must be
   * the garment's only blank, or its variant couldn't be told apart from
   * the others' when variants are made from the garment.
   */
  async function fitsGarment(body: BlankBody, self?: string) {
    if (!body.garment || (body.options?.length ?? 0) > 0) return true;
    const others = (await listGarmentBlanks(db, body.garment)).filter(
      // A blank of the same name is a duplicate: the insert says so (409).
      (b) => b.id !== self && b.name.toLowerCase() !== body.name.toLowerCase(),
    );
    return others.length === 0;
  }

  /** Every blank by name, with how many variants draw on it. */
  admin.get("", async (_req, res) => {
    ok(res, 200, "Blanks fetched", await listBlanks(db));
  });

  /** The garments, with how many blanks each has. */
  admin.get("/garments", async (_req, res) => {
    ok(res, 200, "Garments fetched", await listGarments(db));
  });

  /**
   * Makes a garment: one blank per combination of its options, named
   * "Classic tee, Black, M". counts sets each colour and size's stock
   * and purchased price; a combination left out uses stock and unit_cost.
   * A blank already in this garment takes the count sent for it. A blank
   * of that name that is not in the garment yet joins it and keeps its
   * counted stock.
   */
  admin.post("/garments", async (req, res) => {
    const body = parseBody(GarmentBodySchema, req, res);
    if (!body) return;
    const lists = body.options.map((o) =>
      o.values.map((value) => ({ name: o.name, type: o.type, value })),
    );
    const counts = new Map(
      (body.counts ?? []).map((c) => [c.values.join("|"), c]),
    );
    const blanks = await withTx(db, async (tx) => {
      await ensureGarment(tx, body.garment);
      const out = [];
      // Blanks already in this garment can be recounted. A name match
      // that is not in the garment yet is adopted and keeps its count.
      const already = new Map(
        (await listGarmentBlanks(tx, body.garment)).map((b) => [
          b.name.toLowerCase(),
          b,
        ]),
      );
      for (const combo of combinations(lists)) {
        const key = combo.map((o) => o.value).join("|");
        const entry = counts.get(key);
        const name = [body.garment, ...combo.map((o) => o.value)].join(", ");
        const stock = entry?.stock ?? body.stock;
        const prior = already.get(name.toLowerCase());
        const blank = await upsertGarmentBlank(tx, {
          name,
          // A blank already counted keeps that count until the update
          // below, so an adopted blank is not overwritten on the way in.
          stock: prior ? prior.stock : stock,
          garment: body.garment,
          // pg would send a JS array as a Postgres array, not JSON
          options: JSON.stringify(combo),
          unit_cost: entry?.unit_cost ?? body.unit_cost ?? null,
        });
        if (!blank) throw new Error("upsert garment blank returned no row");
        if (prior && blank.stock !== stock) {
          const counted = await updateBlank(tx, {
            id: blank.id,
            name: blank.name,
            stock,
            price: blank.price,
            unit_cost: blank.unit_cost,
            garment: blank.garment,
            options: JSON.stringify(combo),
          });
          if (!counted) throw new Error("update garment blank returned no row");
          // A higher count is stock added, at the cost just saved.
          out.push(
            (await noteBlankPurchase(
              tx,
              counted.id,
              Math.max(counted.received - blank.received, 0),
            )) ?? counted,
          );
          continue;
        }
        // A new blank, or one whose cost is being entered, records what
        // was bought. Existing purchase rows stay as they were.
        out.push((await noteBlankPurchase(tx, blank.id, 0)) ?? blank);
      }
      return out;
    });
    ok(res, 201, "Garment saved", blanks);
  });

  /**
   * SetGarmentSizeGuide replaces this garment's size chart, or (null)
   * goes back to the store default.
   */
  admin.put("/garments/size-guide", async (req, res) => {
    const body = parseBody(GarmentSizeGuideBodySchema, req, res);
    if (!body) return;
    const exists = await garmentExists(db, body.garment);
    if (!exists?.present) {
      fail(res, 404, "GARMENT_NOT_FOUND", "Garment not found");
      return;
    }
    await ensureGarment(db, body.garment);
    const saved = await setGarmentSizeGuide(db, {
      garment: body.garment,
      size_guide_url: body.size_guide_url ?? null,
    });
    if (!saved) {
      fail(res, 404, "GARMENT_NOT_FOUND", "Garment not found");
      return;
    }
    ok(res, 200, "Size guide updated", {
      garment: body.garment,
      size_guide_url: saved.size_guide_url,
    });
  });

  admin.post("", async (req, res) => {
    const parsed = parseBody(BlankBodySchema, req, res);
    if (!parsed) return;
    // Every blank is in a garment: on its own, one named after it.
    const body = {
      ...parsed,
      garment: parsed.garment ?? parsed.name.slice(0, 60),
    };
    if (!(await fitsGarment(body))) return optionsNeeded(res, body.garment);
    let created;
    try {
      await ensureGarment(db, body.garment);
      created = await createBlank(db, { ...body, ...blankFields(body) });
    } catch (err) {
      if (pgCode(err) === UNIQUE_VIOLATION)
        return duplicateName(res, body.name);
      throw err;
    }
    if (!created) throw new Error("create blank returned no row");
    ok(
      res,
      201,
      "Blank created",
      (await noteBlankPurchase(db, created.id, created.received)) ?? created,
    );
  });

  /**
   * Renames a blank and sets its counted stock (an absolute value, so a
   * retry is harmless); every variant on it takes the new count.
   */
  admin.put("/:blankID", async (req, res) => {
    const id = pathUuid(req, res, "blankID", "INVALID_BLANK_ID", "blank ID");
    if (!id) return;
    const body = parseBody(BlankBodySchema, req, res);
    if (!body) return;
    if (!(await fitsGarment(body, id)))
      return optionsNeeded(res, body.garment!);
    const before = await getBlank(db, id);
    if (!before) return notFound(res);
    let updated;
    try {
      updated = await withTx(db, async (tx) => {
        if (body.garment) await ensureGarment(tx, body.garment);
        const row = await updateBlank(tx, {
          id,
          ...body,
          ...blankFields(body),
        });
        if (!row) return null;
        return (
          (await noteBlankPurchase(
            tx,
            id,
            Math.max(row.received - before.received, 0),
          )) ?? row
        );
      });
    } catch (err) {
      if (pgCode(err) === UNIQUE_VIOLATION)
        return duplicateName(res, body.name);
      throw err;
    }
    if (!updated) return notFound(res);
    ok(res, 200, "Blank updated", updated);
  });

  /** Deletes a blank; its variants keep the count they had, as their own. */
  admin.delete("/:blankID", async (req, res) => {
    const id = pathUuid(req, res, "blankID", "INVALID_BLANK_ID", "blank ID");
    if (!id) return;
    if ((await deleteBlank(db, id)) === 0) return notFound(res);
    ok(res, 200, "Blank deleted");
  });
}

/**
 * A blank body's price, garment and options as the queries take them:
 * options only with a garment, and as JSON (pg would send a JS array as a
 * Postgres array).
 */
function blankFields(body: BlankBody) {
  const garment = body.garment ?? null;
  return {
    price: body.price ?? null,
    unit_cost: body.unit_cost ?? null,
    garment,
    options: garment ? JSON.stringify(body.options ?? []) : null,
  };
}

/** A 400 for a blank without options joining a garment that has others. */
function optionsNeeded(res: Response, garment: string) {
  return res.status(400).json({
    success: false,
    message: "Pick its options",
    code: "VALIDATION_FAILED",
    errors: [
      {
        code: "REQUIRED_FIELD",
        field: "options",
        message: `${garment} already has blanks: add this one from "Add a garment" with its colour and size`,
      },
    ],
  });
}

import type { OrderEditBody, OrderEditItem } from "@repo/types";
import { normalizeEmail } from "../auth/session";
import { normalizeAddress, snapshot } from "../checkout/address";
import { Refusal } from "../checkout/refusal";
import {
  adminGetOrder,
  adminGetOrderForUpdate,
  createOrderItem,
  deleteOrderItemsExcept,
  getOrderItems,
  getOrderVariants,
  lockBlanksOfVariants,
  lockVariants,
  restoreStock,
  takeStock,
  updateOrderAfterEdit,
  updateOrderDetails,
  updateOrderItem,
  variantBlankCosts,
  type GetOrderItemsRow,
  type Order,
} from "../db/gen";
import { withTx, type Pool } from "../db/pool";
import type { Queryable } from "../db/queryable";

const refuse = (message: string) =>
  new Refusal(409, "INVALID_ORDER_TRANSITION", message);

const badItems = (message: string) =>
  new Refusal(400, "VALIDATION_FAILED", message);

/**
 * An admin's change to an order: the email and address always, and the
 * lines when items is given. Items change only on a paid order that has
 * not shipped and has no refund. Stock follows the new lines. Shipping,
 * the discount, credit, and the amount already paid stay as they are.
 */
export async function editOrder(
  db: Pool,
  number: number,
  body: OrderEditBody,
): Promise<Order> {
  const email = normalizeEmail(body.email);
  const address = snapshot(normalizeAddress(body.shipping_address));

  if (body.items === undefined) {
    const order = await updateOrderDetails(db, {
      email,
      shipping_address: address,
      number,
    });
    if (order === null) {
      throw await missingOrClosed(db, number);
    }
    return order;
  }

  return withTx(db, async (tx) => {
    const order = await adminGetOrderForUpdate(tx, number);
    if (order === null) {
      throw new Refusal(404, "ORDER_NOT_FOUND", "Order not found");
    }
    if (order.status === "cancelled" || order.status === "refunded") {
      throw refuse("A cancelled or refunded order cannot be edited");
    }
    if (
      order.status !== "paid" ||
      order.shipped_at !== null ||
      order.refunded_total > 0
    ) {
      throw refuse(
        "Items can be changed only on a paid order that hasn't shipped",
      );
    }

    const current = await getOrderItems(tx, order.id);
    const lines = await rewriteItems(tx, order.id, current, body.items!);
    const subtotal = lines.reduce((sum, line) => sum + line.line_total, 0);
    const total = Math.max(
      0,
      subtotal - order.discount + order.shipping - order.credit,
    );
    const updated = await updateOrderAfterEdit(tx, {
      email,
      shipping_address: address,
      subtotal,
      total,
      id: order.id,
    });
    if (updated === null) throw new Error("update order: no rows");
    return updated;
  });
}

async function missingOrClosed(
  db: Queryable,
  number: number,
): Promise<Refusal> {
  if ((await adminGetOrder(db, number)) === null) {
    return new Refusal(404, "ORDER_NOT_FOUND", "Order not found");
  }
  return refuse("A cancelled or refunded order cannot be edited");
}

interface SavedLine {
  line_total: number;
}

async function rewriteItems(
  tx: Queryable,
  orderId: string,
  current: GetOrderItemsRow[],
  wanted: OrderEditItem[],
): Promise<SavedLine[]> {
  const byId = new Map(current.map((item) => [item.id, item]));
  const seen = new Set<string>();
  for (const line of wanted) {
    if (line.id === undefined) continue;
    if (seen.has(line.id)) throw badItems("Each order line can appear once");
    seen.add(line.id);
    if (!byId.has(line.id)) throw badItems("That line is not on this order");
  }

  const variantIds = [
    ...new Set([
      ...current.flatMap((item) => (item.variant_id ? [item.variant_id] : [])),
      ...wanted.map((line) => line.variant_id),
    ]),
  ];
  await lockBlanksOfVariants(tx, variantIds);
  await lockVariants(tx, variantIds);
  // Give back what the order holds before checking the new quantities.
  await restoreStock(tx, orderId);

  const catalog = new Map(
    (await getOrderVariants(tx, variantIds)).map((row) => [row.id, row]),
  );
  const stock = new Map(
    (await lockVariants(tx, variantIds)).map((row) => [row.id, row]),
  );
  const blanks = new Map(
    (await lockBlanksOfVariants(tx, variantIds)).map((row) => [
      row.id,
      row.stock,
    ]),
  );

  const need = new Map<string, number>();
  const needBlank = new Map<string, number>();
  const saved: {
    id?: string;
    variant_id: string;
    product_id: string | null;
    product_name: string;
    product_slug: string;
    sku: string | null;
    options: string;
    image: string;
    unit_price: number;
    quantity: number;
    line_total: number;
  }[] = [];

  for (const line of wanted) {
    const existing = line.id ? byId.get(line.id) : undefined;
    const sameVariant =
      existing !== undefined && existing.variant_id === line.variant_id;
    const row = catalog.get(line.variant_id);
    if (!sameVariant) {
      if (!row || !row.available) {
        throw refuse("One of the items is no longer for sale");
      }
    }

    const unit = sameVariant ? existing.unit_price : row!.price;
    const quantity = line.quantity;
    saved.push({
      id: existing?.id,
      variant_id: line.variant_id,
      product_id: sameVariant ? existing.product_id : row!.product_id,
      product_name: sameVariant ? existing.product_name : row!.product_name,
      product_slug: sameVariant ? existing.product_slug : row!.product_slug,
      sku: sameVariant ? existing.sku : row!.sku,
      options: sameVariant
        ? JSON.stringify(existing.options ?? [])
        : JSON.stringify(row!.options ?? []),
      image: sameVariant ? existing.image : row!.image,
      unit_price: unit,
      quantity,
      line_total: unit * quantity,
    });

    need.set(line.variant_id, (need.get(line.variant_id) ?? 0) + quantity);
    const blankId =
      stock.get(line.variant_id)?.blank_id ?? row?.blank_id ?? null;
    if (blankId !== null) {
      needBlank.set(blankId, (needBlank.get(blankId) ?? 0) + quantity);
    }
  }

  for (const [variantId, quantity] of need) {
    const held = stock.get(variantId);
    if (!held || held.stock < quantity) {
      throw refuse("There isn't enough stock for one of the items");
    }
  }
  for (const [blankId, quantity] of needBlank) {
    if ((blanks.get(blankId) ?? 0) < quantity) {
      throw refuse("There isn't enough stock for one of the items");
    }
  }

  const keep = saved.flatMap((line) => (line.id ? [line.id] : []));
  await deleteOrderItemsExcept(tx, { order_id: orderId, keep });
  const added = saved.filter((line) => !line.id).map((line) => line.variant_id);
  const costs = new Map(
    added.length === 0
      ? []
      : (await variantBlankCosts(tx, added)).map((row) => [
          row.id,
          row.unit_cost,
        ]),
  );
  for (const line of saved) {
    if (line.id) {
      await updateOrderItem(tx, {
        id: line.id,
        order_id: orderId,
        variant_id: line.variant_id,
        product_id: line.product_id,
        product_name: line.product_name,
        product_slug: line.product_slug,
        sku: line.sku,
        options: line.options,
        image: line.image,
        unit_price: line.unit_price,
        quantity: line.quantity,
        line_total: line.line_total,
      });
    } else {
      await createOrderItem(tx, {
        order_id: orderId,
        variant_id: line.variant_id,
        product_id: line.product_id,
        product_name: line.product_name,
        product_slug: line.product_slug,
        sku: line.sku,
        options: line.options,
        image: line.image,
        unit_price: line.unit_price,
        quantity: line.quantity,
        line_total: line.line_total,
        blank_unit_cost: costs.get(line.variant_id) ?? null,
      });
    }
  }

  const ids = [...need.keys()];
  await takeStock(tx, {
    ids,
    quantities: ids.map((id) => need.get(id) ?? 0),
  });

  return saved;
}

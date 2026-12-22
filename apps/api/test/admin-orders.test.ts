import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { CheckoutService } from "../src/checkout/service";
import { createProductVariant, type User } from "../src/db/gen";
import { placeOrder, setupCheckoutApp, stockOf } from "./checkout-helpers";
import { cookieFor, makeUser, signIn } from "./helpers";

// The admin's fulfilment actions: each answers with the order as it now is
// (the same shape as GET /admin/orders/:number), or sends the checkout
// service's refusal as it is.

const ctx = setupCheckoutApp();
const { http, db, cfg, payments, service, deps } = ctx;

let admin = "";
let shopper: User;
beforeEach(async () => {
  payments.reset();
  deps.checkout = service;
  admin = (await signIn(db, cfg, "admin")).cookie;
  shopper = await makeUser(db, { name: "Aino Virtanen" });
});

const post = (path: string, body?: object) => {
  const r = http().post(`/api/v1/admin/orders/${path}`).set("Cookie", admin);
  return body === undefined ? r : r.send(body);
};

describe("POST /admin/orders/:number/ship", () => {
  it("ships a paid order with its tracking number", async () => {
    const { number } = await placeOrder(ctx, shopper.id);
    const res = await post(`${number}/ship`, {
      tracking_number: "  JJFI123  ",
    });
    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Order shipped");
    expect(res.body.data).toMatchObject({
      status: "shipped",
      tracking_number: "JJFI123",
      customer: { id: shopper.id, name: "Aino Virtanen" },
    });
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0]).toHaveProperty("stock_shortfall", 0);
    expect(res.body.data.payment).not.toBeNull();
  });

  it("ships without a tracking number", async () => {
    const { number } = await placeOrder(ctx, shopper.id);
    const res = await post(`${number}/ship`, {});
    expect(res.status).toBe(200);
    expect(res.body.data.tracking_number).toBeNull();
  });

  it("refuses an order that isn't paid", async () => {
    const { number } = await placeOrder(ctx, shopper.id);
    await post(`${number}/ship`, {});
    const again = await post(`${number}/ship`, {});
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("INVALID_ORDER_TRANSITION");
  });

  it("validates the order number, the body and the order", async () => {
    expect((await post("abc/ship", {})).body.code).toBe("INVALID_ORDER_NUMBER");
    const missing = await post("99999/ship", {});
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe("ORDER_NOT_FOUND");
    const { number } = await placeOrder(ctx, shopper.id);
    const long = await post(`${number}/ship`, {
      tracking_number: "x".repeat(65),
    });
    expect(long.status).toBe(400);
    expect(long.body.errors[0]).toMatchObject({
      code: "TOO_LONG",
      field: "tracking_number",
    });
    const empty = await post(`${number}/ship`);
    expect(empty.status).toBe(400);
    expect(empty.body.errors).toEqual([
      { code: "INVALID_REQUEST", message: "Invalid request body" },
    ]);
  });

  it("is for admins only", async () => {
    const customer = cookieFor(cfg, shopper);
    const res = await http()
      .post("/api/v1/admin/orders/1001/ship")
      .set("Cookie", customer)
      .send({});
    expect(res.status).toBe(403);
  });
});

describe("POST /admin/orders/:number/deliver", () => {
  it("delivers a shipped order, and only a shipped one", async () => {
    const { number } = await placeOrder(ctx, shopper.id);
    const early = await post(`${number}/deliver`);
    expect(early.status).toBe(409);
    await post(`${number}/ship`, {});
    const res = await post(`${number}/deliver`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      message: "Order delivered",
      data: { status: "delivered" },
    });
    expect(res.body.data.delivered_at).not.toBeNull();
  });
});

describe("POST /admin/orders/:number/cancel", () => {
  it("cancels an unpaid order and returns its stock", async () => {
    const { number, variant } = await placeOrder(ctx, shopper.id, {
      quantity: 2,
      stock: 5,
      paid: false,
    });
    expect(await stockOf(db, variant.id)).toBe(3);
    const res = await post(`${number}/cancel`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      message: "Order cancelled",
      data: { status: "cancelled", payment: null },
    });
    expect(await stockOf(db, variant.id)).toBe(5);
  });

  it("refuses a paid order", async () => {
    const { number } = await placeOrder(ctx, shopper.id);
    const res = await post(`${number}/cancel`);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("INVALID_ORDER_TRANSITION");
  });
});

describe("POST /admin/orders/:number/refund", () => {
  it("refunds in full, with the stock back when asked", async () => {
    const { number, variant } = await placeOrder(ctx, shopper.id, {
      quantity: 2,
      stock: 5,
    });
    const res = await post(`${number}/refund`, { restock: true });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      message: "Order refunded",
      data: { status: "refunded" },
    });
    expect(res.body.data.payment.refunded_at).not.toBeNull();
    expect(await stockOf(db, variant.id)).toBe(5);
  });

  it("keeps the stock out without restock", async () => {
    const { number, variant } = await placeOrder(ctx, shopper.id, {
      quantity: 2,
      stock: 5,
    });
    await post(`${number}/refund`, { restock: false });
    expect(await stockOf(db, variant.id)).toBe(3);
  });

  it("requires restock", async () => {
    const { number } = await placeOrder(ctx, shopper.id);
    const res = await post(`${number}/refund`, {});
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([
      {
        code: "REQUIRED_FIELD",
        field: "restock",
        message: "Restock is required",
      },
    ]);
    const typed = await post(`${number}/refund`, { restock: "yes" });
    expect(typed.body.errors).toEqual([
      {
        code: "INVALID_TYPE",
        field: "restock",
        message: "Restock must be true or false",
      },
    ]);
  });

  it("answers 503 without payments, before anything else", async () => {
    deps.checkout = new CheckoutService(db, null, cfg.frontendUrl);
    const res = await post("abc/refund", {});
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      success: false,
      message: "Payments are not set up on this server",
      code: "PAYMENTS_UNAVAILABLE",
    });
  });
});

const EDIT = {
  email: "  Packing@Example.COM ",
  shipping_address: {
    full_name: "  Aino   Virtanen ",
    phone: "040 123 4567",
    line1: "Mannerheimintie 1",
    line2: "A 4",
    city: "Helsinki",
    postal_code: "00100",
    country: "FI",
  },
};

describe("PUT /admin/orders/:number", () => {
  const put = (number: number | string, body: object) =>
    http()
      .put(`/api/v1/admin/orders/${number}`)
      .set("Cookie", admin)
      .send(body);

  it("sets the email and shipping address, and the customer sees them", async () => {
    const { number } = await placeOrder(ctx, shopper.id);
    const before = await http()
      .get(`/api/v1/admin/orders/${number}`)
      .set("Cookie", admin);
    const res = await put(number, EDIT);
    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Order updated");
    expect(res.body.data).toMatchObject({
      status: "paid",
      email: "packing@example.com",
      total: before.body.data.total,
      shipping_address: {
        full_name: "Aino Virtanen",
        phone: "040 123 4567",
        line1: "Mannerheimintie 1",
        line2: "A 4",
        city: "Helsinki",
        region: "",
        postal_code: "00100",
        country: "FI",
      },
    });
    expect(res.body.data.items).toEqual(before.body.data.items);
    const mine = await http()
      .get(`/api/v1/orders/${number}`)
      .set("Cookie", cookieFor(cfg, shopper));
    expect(mine.body.data.email).toBe("packing@example.com");
    expect(mine.body.data.shipping_address.city).toBe("Helsinki");
  });

  it("edits a shipped order and refuses a cancelled or refunded one", async () => {
    const shipped = await placeOrder(ctx, shopper.id);
    await post(`${shipped.number}/ship`, {});
    expect((await put(shipped.number, EDIT)).status).toBe(200);

    const pending = await placeOrder(ctx, shopper.id, { paid: false });
    await post(`${pending.number}/cancel`);
    const cancelled = await put(pending.number, EDIT);
    expect(cancelled.status).toBe(409);
    expect(cancelled.body.code).toBe("INVALID_ORDER_TRANSITION");

    const paid = await placeOrder(ctx, shopper.id);
    await post(`${paid.number}/refund`, { restock: true });
    const refunded = await put(paid.number, EDIT);
    expect(refunded.status).toBe(409);
    expect(refunded.body.code).toBe("INVALID_ORDER_TRANSITION");
  });

  it("validates the order number, the body and the order", async () => {
    expect((await put("abc", EDIT)).body.code).toBe("INVALID_ORDER_NUMBER");
    expect((await put(99999, EDIT)).status).toBe(404);
    const { number } = await placeOrder(ctx, shopper.id);
    const badEmail = await put(number, { ...EDIT, email: "not-an-email" });
    expect(badEmail.status).toBe(400);
    expect(badEmail.body.errors[0].field).toBe("email");
    const badCountry = await put(number, {
      ...EDIT,
      shipping_address: { ...EDIT.shipping_address, country: "XX" },
    });
    expect(badCountry.status).toBe(400);
    expect(badCountry.body.errors[0].field).toBe("shipping_address.country");
  });

  it("is for admins only", async () => {
    const res = await http()
      .put("/api/v1/admin/orders/1001")
      .set("Cookie", cookieFor(cfg, shopper))
      .send(EDIT);
    expect(res.status).toBe(403);
  });

  it("changes a paid order's lines, stock and total, and the customer sees them", async () => {
    const placed = await placeOrder(ctx, shopper.id, {
      quantity: 1,
      stock: 5,
      price: 2500,
    });
    const before = await http()
      .get(`/api/v1/admin/orders/${placed.number}`)
      .set("Cookie", admin);
    const line = before.body.data.items[0];
    const other = await createProductVariant(db, {
      product_id: placed.product.id,
      sku: `SKU-${randomUUID().slice(0, 8)}`,
      stock: 4,
      images: [],
      image_public_ids: [],
      selling_price: 3000,
      offer_price: null,
      offer_expires_at: null,
      is_default: false,
      is_active: true,
      option_combination_key: randomUUID(),
      blank_id: null,
    });

    const qty = await put(placed.number, {
      ...EDIT,
      items: [{ id: line.id, variant_id: line.variant_id, quantity: 3 }],
    });
    expect(qty.status).toBe(200);
    expect(qty.body.data.items).toHaveLength(1);
    expect(qty.body.data.items[0]).toMatchObject({
      id: line.id,
      variant_id: line.variant_id,
      quantity: 3,
      unit_price: 2500,
      line_total: 7500,
    });
    expect(qty.body.data.subtotal).toBe(7500);
    expect(qty.body.data.total).toBe(
      7500 - before.body.data.discount + before.body.data.shipping,
    );
    expect(qty.body.data.payment.amount).toBe(before.body.data.payment.amount);
    expect(await stockOf(db, placed.variant.id)).toBe(2);

    const swapped = await put(placed.number, {
      ...EDIT,
      items: [{ id: line.id, variant_id: other!.id, quantity: 1 }],
    });
    expect(swapped.status).toBe(200);
    expect(swapped.body.data.items[0]).toMatchObject({
      id: line.id,
      variant_id: other!.id,
      quantity: 1,
      unit_price: 3000,
      line_total: 3000,
    });
    expect(await stockOf(db, placed.variant.id)).toBe(5);
    expect(await stockOf(db, other!.id)).toBe(3);

    const added = await put(placed.number, {
      ...EDIT,
      items: [
        { id: line.id, variant_id: other!.id, quantity: 1 },
        { variant_id: placed.variant.id, quantity: 2 },
      ],
    });
    expect(added.status).toBe(200);
    expect(added.body.data.items).toHaveLength(2);
    expect(added.body.data.subtotal).toBe(3000 + 5000);
    expect(await stockOf(db, placed.variant.id)).toBe(3);
    expect(await stockOf(db, other!.id)).toBe(3);

    const mine = await http()
      .get(`/api/v1/orders/${placed.number}`)
      .set("Cookie", cookieFor(cfg, shopper));
    expect(mine.body.data.items).toHaveLength(2);
    expect(mine.body.data.subtotal).toBe(8000);
  });

  it("refuses item changes that the order or the stock cannot take", async () => {
    const pending = await placeOrder(ctx, shopper.id, { paid: false });
    const pendingOrder = await http()
      .get(`/api/v1/admin/orders/${pending.number}`)
      .set("Cookie", admin);
    const pendingEdit = await put(pending.number, {
      ...EDIT,
      items: [
        {
          id: pendingOrder.body.data.items[0].id,
          variant_id: pending.variant.id,
          quantity: 2,
        },
      ],
    });
    expect(pendingEdit.status).toBe(409);

    const shipped = await placeOrder(ctx, shopper.id);
    await post(`${shipped.number}/ship`, {});
    const shippedOrder = await http()
      .get(`/api/v1/admin/orders/${shipped.number}`)
      .set("Cookie", admin);
    expect(
      (
        await put(shipped.number, {
          ...EDIT,
          items: [
            {
              id: shippedOrder.body.data.items[0].id,
              variant_id: shipped.variant.id,
              quantity: 1,
            },
          ],
        })
      ).status,
    ).toBe(409);

    const short = await placeOrder(ctx, shopper.id, { quantity: 1, stock: 2 });
    const shortOrder = await http()
      .get(`/api/v1/admin/orders/${short.number}`)
      .set("Cookie", admin);
    const tooMany = await put(short.number, {
      ...EDIT,
      items: [
        {
          id: shortOrder.body.data.items[0].id,
          variant_id: short.variant.id,
          quantity: 3,
        },
      ],
    });
    expect(tooMany.status).toBe(409);
    expect(tooMany.body.message).toMatch(/stock/i);
    expect(await stockOf(db, short.variant.id)).toBe(1);
  });
});

describe("PUT /admin/orders/:number/tracking", () => {
  const put = (number: number | string, body: object) =>
    http()
      .put(`/api/v1/admin/orders/${number}/tracking`)
      .set("Cookie", admin)
      .send(body);

  it("adds a tracking number to an order shipped without one, and the customer sees it", async () => {
    const { number } = await placeOrder(ctx, shopper.id);
    await post(`${number}/ship`, {});
    const res = await put(number, { tracking_number: "  JJFI6012345678  " });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      message: "Tracking number updated",
      data: { status: "shipped", tracking_number: "JJFI6012345678" },
    });
    const mine = await http()
      .get(`/api/v1/orders/${number}`)
      .set("Cookie", cookieFor(cfg, shopper));
    expect(mine.body.data.tracking_number).toBe("JJFI6012345678");
  });

  it("changes it on a delivered order, and an empty one removes it", async () => {
    const { number } = await placeOrder(ctx, shopper.id);
    await post(`${number}/ship`, { tracking_number: "OLD1" });
    await post(`${number}/deliver`);
    expect(
      (await put(number, { tracking_number: "NEW2" })).body.data,
    ).toMatchObject({ status: "delivered", tracking_number: "NEW2" });
    const cleared = await put(number, { tracking_number: " " });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.tracking_number).toBeNull();
  });

  it("refuses an order that isn't shipped or delivered", async () => {
    const { number } = await placeOrder(ctx, shopper.id);
    const res = await put(number, { tracking_number: "X1" });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      success: false,
      code: "INVALID_ORDER_TRANSITION",
      message: "Only a shipped or delivered order has a tracking number",
    });
  });

  it("validates the order number, the body and the order", async () => {
    expect((await put("abc", { tracking_number: "X" })).body.code).toBe(
      "INVALID_ORDER_NUMBER",
    );
    expect((await put(99999, { tracking_number: "X" })).status).toBe(404);
    const { number } = await placeOrder(ctx, shopper.id);
    await post(`${number}/ship`, {});
    const missing = await put(number, {});
    expect(missing.body.errors).toEqual([
      {
        code: "REQUIRED_FIELD",
        field: "tracking_number",
        message: "Tracking number is required",
      },
    ]);
    const long = await put(number, { tracking_number: "x".repeat(65) });
    expect(long.body.errors[0]).toMatchObject({
      code: "TOO_LONG",
      message: "Tracking number cannot exceed 64 characters",
    });
  });

  it("is for admins only", async () => {
    const res = await http()
      .put("/api/v1/admin/orders/1001/tracking")
      .set("Cookie", cookieFor(cfg, shopper))
      .send({ tracking_number: "X" });
    expect(res.status).toBe(403);
  });
});

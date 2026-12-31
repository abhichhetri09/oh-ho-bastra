import { beforeEach, describe, expect, it } from "vitest";
import { createBlank, type User } from "../src/db/gen";
import {
  ADDRESS,
  addToCart,
  makeVariant,
  setupCheckoutApp,
  stockOf,
} from "./checkout-helpers";
import { cookieFor, makeUser } from "./helpers";

const { http, db, cfg, payments, service } = setupCheckoutApp();

let user: User;
let admin = "";
beforeEach(async () => {
  payments.reset();
  user = await makeUser(db);
  admin = cookieFor(cfg, await makeUser(db, { role: "admin" }));
});

const blankStock = async (id: string) =>
  (await db.query("SELECT stock FROM blanks WHERE id = $1", [id])).rows[0]
    .stock as number;

const link = (variantId: string, blankId: string | null) =>
  db.query("UPDATE product_variants SET blank_id = $2 WHERE id = $1", [
    variantId,
    blankId,
  ]);

/** Two prints (separate products) on one blank of `stock`. */
async function twoPrints(stock: number) {
  const blank = (await createBlank(db, {
    name: `Tee Black M ${Math.random()}`,
    stock,
    price: null,
    unit_cost: null,
    garment: null,
    options: null,
  }))!;
  const a = (await makeVariant(db, { name: "Mountain", stock: 99 })).variant;
  const b = (await makeVariant(db, { name: "Logo", stock: 3 })).variant;
  await link(a.id, blank.id);
  await link(b.id, blank.id);
  return { blank, a, b };
}

describe("blank stock", () => {
  it("a linked variant takes the blank's count", async () => {
    const { a, b } = await twoPrints(10);
    expect(await stockOf(db, a.id)).toBe(10);
    expect(await stockOf(db, b.id)).toBe(10);
  });

  it("selling one print takes from every print on the blank", async () => {
    const { blank, a, b } = await twoPrints(10);
    await addToCart(db, user.id, a.id, 2);
    await service.start(user.id, { address: ADDRESS });
    expect(await blankStock(blank.id)).toBe(8);
    expect(await stockOf(db, a.id)).toBe(8);
    expect(await stockOf(db, b.id)).toBe(8);
  });

  it("two prints in one bag are taken together", async () => {
    const { blank, a, b } = await twoPrints(10);
    await addToCart(db, user.id, a.id, 2);
    await addToCart(db, user.id, b.id, 3);
    await service.start(user.id, { address: ADDRESS });
    expect(await blankStock(blank.id)).toBe(5);
    expect(await stockOf(db, a.id)).toBe(5);
    expect(await stockOf(db, b.id)).toBe(5);
  });

  it("refuses a bag whose prints together need more than the blank", async () => {
    const { blank, a, b } = await twoPrints(3);
    await addToCart(db, user.id, a.id, 2);
    await addToCart(db, user.id, b.id, 2);
    const cart = await http()
      .get("/api/v1/cart")
      .set("Cookie", cookieFor(cfg, user));
    expect(cart.body.data.has_issues).toBe(true);
    await expect(
      service.start(user.id, { address: ADDRESS }),
    ).rejects.toMatchObject({ code: "CART_HAS_ISSUES" });
    expect(await blankStock(blank.id)).toBe(3);
  });

  it("adding to the bag counts the bag's other prints on the blank", async () => {
    const { a, b } = await twoPrints(5);
    const shopper = cookieFor(cfg, user);
    const add = (variant_id: string, quantity: number) =>
      http()
        .post("/api/v1/cart/items")
        .set("Cookie", shopper)
        .send({ variant_id, quantity });
    expect((await add(a.id, 3)).status).toBe(200);
    expect((await add(b.id, 2)).status).toBe(200);
    const refused = await add(b.id, 1);
    expect(refused.status).toBe(409);
    expect(refused.body.message).toMatch(/shares stock with another item/);
    const cart = await http().get("/api/v1/cart").set("Cookie", shopper);
    const line = cart.body.data.items.find(
      (l: { variant_id: string }) => l.variant_id === b.id,
    );
    expect(line).toMatchObject({ blank_id: expect.any(String), stock: 2 });
  });

  it("cancelling an order puts the blank back", async () => {
    const { blank, a, b } = await twoPrints(10);
    await addToCart(db, user.id, a.id, 4);
    const { order_number } = await service.start(user.id, {
      address: ADDRESS,
    });
    await service.cancelPending(order_number);
    expect(await blankStock(blank.id)).toBe(10);
    expect(await stockOf(db, b.id)).toBe(10);
  });

  it("counting a linked variant counts the blank", async () => {
    const { blank, a, b } = await twoPrints(10);
    await db.query("UPDATE product_variants SET stock = 4 WHERE id = $1", [
      a.id,
    ]);
    expect(await blankStock(blank.id)).toBe(4);
    expect(await stockOf(db, b.id)).toBe(4);
  });

  it("a variant without a blank keeps its own count", async () => {
    const { a } = await twoPrints(10);
    const own = (await makeVariant(db, { stock: 7 })).variant;
    await addToCart(db, user.id, a.id, 1);
    await service.start(user.id, { address: ADDRESS });
    expect(await stockOf(db, own.id)).toBe(7);
  });

  it("unlinking keeps the count as the variant's own", async () => {
    const { blank, a, b } = await twoPrints(10);
    await link(a.id, null);
    await db.query("UPDATE product_variants SET stock = 2 WHERE id = $1", [
      a.id,
    ]);
    expect(await blankStock(blank.id)).toBe(10);
    expect(await stockOf(db, b.id)).toBe(10);
  });
});

describe("admin blanks API", () => {
  it("creates, counts (variants follow), and deletes", async () => {
    const created = await http()
      .post("/api/v1/admin/blanks")
      .set("Cookie", admin)
      .send({ name: "Plain tee White L", stock: 6 });
    expect(created.status).toBe(201);
    const id = created.body.data.id as string;

    const v = (await makeVariant(db, { stock: 1 })).variant;
    const linked = await http()
      .put(`/api/v1/admin/products/${v.product_id}/variants/${v.id}`)
      .set("Cookie", admin)
      .send({
        images: ["https://images.test/a.jpg"],
        image_public_ids: ["a"],
        selling_price: 2500,
        is_default: true,
        is_active: true,
        blank_id: id,
      });
    expect(linked.status).toBe(200);
    expect(linked.body.data.stock).toBe(6);

    const dup = await http()
      .post("/api/v1/admin/blanks")
      .set("Cookie", admin)
      .send({ name: "plain TEE white l", stock: 1 });
    expect(dup.status).toBe(409);

    const counted = await http()
      .put(`/api/v1/admin/blanks/${id}`)
      .set("Cookie", admin)
      .send({ name: "Plain tee White L", stock: 12 });
    expect(counted.status).toBe(200);
    expect(await stockOf(db, v.id)).toBe(12);

    const list = await http().get("/api/v1/admin/blanks").set("Cookie", admin);
    expect(list.body.data.find((b: { id: string }) => b.id === id).sold).toBe(
      0,
    );
    expect(
      list.body.data.find((b: { id: string }) => b.id === id).variant_count,
    ).toBe(1);

    const del = await http()
      .delete(`/api/v1/admin/blanks/${id}`)
      .set("Cookie", admin);
    expect(del.status).toBe(200);
    expect(await stockOf(db, v.id)).toBe(12);
  });

  it("refuses an unknown blank on a variant", async () => {
    const v = (await makeVariant(db)).variant;
    const res = await http()
      .put(`/api/v1/admin/products/${v.product_id}/variants/${v.id}`)
      .set("Cookie", admin)
      .send({
        images: ["https://images.test/a.jpg"],
        image_public_ids: ["a"],
        selling_price: 2500,
        is_default: true,
        is_active: true,
        blank_id: "0f6ada99-b884-4c07-88d4-7843a41cdda8",
      });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("BLANK_NOT_FOUND");
  });

  it("adds a single blank to a garment with its price and options", async () => {
    const garment = `Solo tee ${Math.random()}`;
    const res = await http()
      .post("/api/v1/admin/blanks")
      .set("Cookie", admin)
      .send({
        name: `${garment}, Black, M`,
        stock: 3,
        price: 2900,
        garment,
        options: [
          { name: "Colour", value: "Black", type: "color" },
          { name: "Size", value: "M", type: "text" },
        ],
      });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      garment,
      price: 2900,
      options: [
        { name: "Colour", value: "Black", type: "color" },
        { name: "Size", value: "M", type: "text" },
      ],
    });

    // Saving it without a garment takes it out, options and all.
    const put = await http()
      .put(`/api/v1/admin/blanks/${res.body.data.id}`)
      .set("Cookie", admin)
      .send({ name: `${garment}, Black, M`, stock: 3, price: 2900 });
    expect(put.status).toBe(200);
    expect(put.body.data).toMatchObject({ garment: null, options: [] });
  });

  it("puts a blank made on its own in a garment named after it", async () => {
    const name = `Bare ${Math.random()}`.slice(0, 40);
    const res = await http()
      .post("/api/v1/admin/blanks")
      .set("Cookie", admin)
      .send({ name, stock: 1, price: 1200 });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ garment: name, options: [] });
  });

  it("keeps total stock when the count goes down, and adds when it goes up", async () => {
    const created = await http()
      .post("/api/v1/admin/blanks")
      .set("Cookie", admin)
      .send({ name: `Received ${Math.random()}`.slice(0, 40), stock: 6 });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ stock: 6, received: 6 });
    const id = created.body.data.id as string;

    const lowered = await http()
      .put(`/api/v1/admin/blanks/${id}`)
      .set("Cookie", admin)
      .send({ name: created.body.data.name, stock: 2 });
    expect(lowered.status).toBe(200);
    expect(lowered.body.data).toMatchObject({ stock: 2, received: 6 });

    const raised = await http()
      .put(`/api/v1/admin/blanks/${id}`)
      .set("Cookie", admin)
      .send({ name: created.body.data.name, stock: 9 });
    expect(raised.status).toBe(200);
    expect(raised.body.data).toMatchObject({ stock: 9, received: 13 });
  });

  it("counts sold pieces from paid orders, not from stock that only left the shelf", async () => {
    const { blank, a } = await twoPrints(10);
    const listed = async () => {
      const list = await http()
        .get("/api/v1/admin/blanks")
        .set("Cookie", admin);
      return list.body.data.find((b: { id: string }) => b.id === blank.id) as {
        sold: number;
        stock: number;
      };
    };

    await addToCart(db, user.id, a.id, 2);
    const { order_number } = await service.start(user.id, {
      address: ADDRESS,
    });
    expect(await blankStock(blank.id)).toBe(8);
    expect((await listed()).sold).toBe(0);

    const session = await db.query(
      "SELECT stripe_session_id FROM orders WHERE number = $1",
      [order_number],
    );
    payments.pay(session.rows[0].stripe_session_id);
    await service.reconcile(session.rows[0].stripe_session_id);
    expect(await listed()).toMatchObject({ sold: 2, stock: 8 });

    const lowered = await http()
      .put(`/api/v1/admin/blanks/${blank.id}`)
      .set("Cookie", admin)
      .send({ name: blank.name, stock: 5 });
    expect(lowered.status).toBe(200);
    expect(await listed()).toMatchObject({ sold: 2, stock: 5 });
  });

  it("uses the purchased price for spend whenever that price is set", async () => {
    const created = await http()
      .post("/api/v1/admin/blanks")
      .set("Cookie", admin)
      .send({
        name: `Cost ${Math.random()}`.slice(0, 40),
        stock: 5,
        unit_cost: 1000,
      });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      stock: 5,
      received: 5,
      unit_cost: 1000,
      spent: 5000,
    });
    const id = created.body.data.id as string;

    const dearer = await http()
      .put(`/api/v1/admin/blanks/${id}`)
      .set("Cookie", admin)
      .send({
        name: created.body.data.name,
        stock: 5,
        unit_cost: 1200,
      });
    expect(dearer.status).toBe(200);
    expect(dearer.body.data).toMatchObject({
      unit_cost: 1200,
      spent: 6000,
    });

    const restocked = await http()
      .put(`/api/v1/admin/blanks/${id}`)
      .set("Cookie", admin)
      .send({
        name: created.body.data.name,
        stock: 8,
        unit_cost: 1200,
      });
    expect(restocked.status).toBe(200);
    expect(restocked.body.data).toMatchObject({
      stock: 8,
      received: 8,
      unit_cost: 1200,
      spent: 9600,
    });
  });

  it("falls back to saved purchases when no purchased price is set", async () => {
    const created = await http()
      .post("/api/v1/admin/blanks")
      .set("Cookie", admin)
      .send({
        name: `NoPrice ${Math.random()}`.slice(0, 40),
        stock: 5,
        unit_cost: 1000,
      });
    expect(created.status).toBe(201);
    const id = created.body.data.id as string;
    await db.query("UPDATE blanks SET unit_cost = NULL WHERE id = $1", [id]);
    const listed = (
      await http().get("/api/v1/admin/blanks").set("Cookie", admin)
    ).body.data.find((b: { id: string }) => b.id === id);
    expect(listed).toMatchObject({ unit_cost: null, spent: 5000 });
  });

  it("refuses a blank without options joining a garment with others", async () => {
    const garment = `Crowded ${Math.random()}`.slice(0, 40);
    const first = await http()
      .post("/api/v1/admin/blanks")
      .set("Cookie", admin)
      .send({ name: `${garment} one`, stock: 1, garment });
    expect(first.status).toBe(201);
    const second = await http()
      .post("/api/v1/admin/blanks")
      .set("Cookie", admin)
      .send({ name: `${garment} two`, stock: 1, garment });
    expect(second.status).toBe(400);
    expect(second.body.errors[0].field).toBe("options");
  });
});

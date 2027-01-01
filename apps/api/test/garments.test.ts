import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { createBlank, createProduct } from "../src/db/gen";
import { makeVariant, setupCheckoutApp } from "./checkout-helpers";
import { cookieFor, makeUser, signIn } from "./helpers";

const { http, db, cfg } = setupCheckoutApp();

let admin = "";
beforeEach(async () => {
  admin = cookieFor(cfg, await makeUser(db, { role: "admin" }));
});

const garmentBody = (garment: string, colours = ["Black", "White"]) => ({
  garment,
  options: [
    { name: "Colour", type: "color", values: colours },
    { name: "Size", type: "text", values: ["S", "M", "L"] },
  ],
  unit_cost: 1000,
  stock: 4,
});

const saveGarment = (body: unknown) =>
  http()
    .post("/api/v1/admin/blanks/garments")
    .set("Cookie", admin)
    .send(body as object);

async function printProduct() {
  return (await createProduct(db, {
    name: "Mountain",
    slug: `mountain-${randomUUID().slice(0, 8)}`,
    category_id: null,
    description: null,
    features: [],
    images: ["https://images.test/m.jpg"],
    image_public_ids: ["m"],
    is_active: true,
    is_featured: false,
  }))!;
}

const generate = (productId: string, body: unknown) =>
  http()
    .post(`/api/v1/admin/products/${productId}/variants/generate`)
    .set("Cookie", admin)
    .send(body as object);

describe("garments", () => {
  it("makes one blank per colour and size, and adopts a blank of that name", async () => {
    const garment = `Tee ${randomUUID().slice(0, 6)}`;
    const old = (await createBlank(db, {
      name: `${garment}, Black, M`,
      stock: 9,
      price: null,
      unit_cost: null,
      garment: null,
      options: null,
    }))!;

    const res = await saveGarment(garmentBody(garment));
    expect(res.status).toBe(201);
    expect(res.body.data).toHaveLength(6);
    expect(res.body.data[0].name).toBe(`${garment}, Black, S`);
    expect(res.body.data[0].options).toEqual([
      { name: "Colour", type: "color", value: "Black" },
      { name: "Size", type: "text", value: "S" },
    ]);
    const adopted = res.body.data.find((b: { id: string }) => b.id === old.id);
    expect(adopted).toMatchObject({
      stock: 9,
      garment,
      unit_cost: 1000,
      spent: 9000,
    });

    const list = await http()
      .get("/api/v1/admin/blanks/garments")
      .set("Cookie", admin);
    expect(list.body.data).toContainEqual({
      garment,
      blank_count: 6,
      size_guide_url: null,
    });
  });

  it("starts each colour and size with its own purchased price", async () => {
    const garment = `Tee ${randomUUID().slice(0, 6)}`;
    const res = await saveGarment({
      garment,
      options: [{ name: "Colour", type: "color", values: ["Black", "White"] }],
      stock: 2,
      counts: [
        { values: ["Black"], stock: 2, unit_cost: 800 },
        { values: ["White"], stock: 2, unit_cost: 1100 },
      ],
    });
    expect(res.status).toBe(201);
    expect(
      Object.fromEntries(
        res.body.data.map((b: { name: string; unit_cost: number }) => [
          b.name,
          b.unit_cost,
        ]),
      ),
    ).toEqual({
      [`${garment}, Black`]: 800,
      [`${garment}, White`]: 1100,
    });
  });

  it("recounts a blank already in the garment, and leaves an adopted blank's count", async () => {
    const garment = `Tee ${randomUUID().slice(0, 6)}`;
    const adopted = (await createBlank(db, {
      name: `${garment}, White`,
      stock: 9,
      price: null,
      unit_cost: null,
      garment: null,
      options: null,
    }))!;
    const first = await saveGarment({
      garment,
      options: [{ name: "Colour", type: "color", values: ["Black", "White"] }],
      stock: 4,
      unit_cost: 1000,
    });
    expect(first.status).toBe(201);
    expect(
      first.body.data.find((b: { id: string }) => b.id === adopted.id),
    ).toMatchObject({ stock: 9, garment });

    const black = first.body.data.find(
      (b: { name: string }) => b.name === `${garment}, Black`,
    ) as { id: string; received: number };
    const again = await saveGarment({
      garment,
      options: [{ name: "Colour", type: "color", values: ["Black", "White"] }],
      stock: 0,
      counts: [
        { values: ["Black"], stock: 7, unit_cost: 1000 },
        { values: ["White"], stock: 2, unit_cost: 1000 },
      ],
    });
    expect(again.status).toBe(201);
    expect(
      Object.fromEntries(
        again.body.data.map(
          (b: { name: string; stock: number; received: number }) => [
            b.name,
            { stock: b.stock, received: b.received },
          ],
        ),
      ),
    ).toEqual({
      [`${garment}, Black`]: { stock: 7, received: black.received + 3 },
      [`${garment}, White`]: { stock: 2, received: 9 },
    });
  });

  it("starts each new colour and size with its own count", async () => {
    const garment = `Tee ${randomUUID().slice(0, 6)}`;
    const res = await saveGarment({
      ...garmentBody(garment, ["Black", "White", "Green"]),
      options: [
        { name: "Colour", type: "color", values: ["Black", "White", "Green"] },
      ],
      stock: 0,
      counts: [
        { values: ["Black"], stock: 5 },
        { values: ["White"], stock: 3 },
        { values: ["Green"], stock: 10 },
      ],
    });
    expect(res.status).toBe(201);
    expect(
      Object.fromEntries(
        res.body.data.map((b: { name: string; stock: number }) => [
          b.name,
          b.stock,
        ]),
      ),
    ).toEqual({
      [`${garment}, Black`]: 5,
      [`${garment}, White`]: 3,
      [`${garment}, Green`]: 10,
    });
  });

  it("refuses a count for a colour and size the garment does not have", async () => {
    const res = await saveGarment({
      ...garmentBody("Tee"),
      counts: [{ values: ["Navy", "M"], stock: 2 }],
    });
    expect(res.status).toBe(400);
    expect(res.body.errors[0].field).toBe("counts.0.values");
  });

  it("refuses more than 200 combinations", async () => {
    const values = (n: number, p: string) =>
      Array.from({ length: n }, (_, i) => `${p}${i}`);
    const res = await saveGarment({
      ...garmentBody("Huge"),
      options: [
        { name: "Colour", type: "color", values: values(30, "C") },
        { name: "Size", type: "text", values: values(7, "S") },
      ],
    });
    expect(res.status).toBe(400);
  });
});

describe("generate variants", () => {
  it("makes a variant per blank, linked, priced and with a default", async () => {
    const garment = `Tee ${randomUUID().slice(0, 6)}`;
    await saveGarment(garmentBody(garment));
    const product = await printProduct();

    const res = await generate(product.id, { garment, selling_price: 2500 });
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ created: 6, skipped: 0 });

    const list = await http()
      .get(`/api/v1/admin/products/${product.id}/variants`)
      .set("Cookie", admin);
    const variants = list.body.data as {
      is_default: boolean;
      selling_price: number;
      stock: number;
      blank_id: string | null;
      images: string[];
    }[];
    expect(variants).toHaveLength(6);
    expect(variants.filter((v) => v.is_default)).toHaveLength(1);
    for (const v of variants) {
      expect(v).toMatchObject({ selling_price: 2500, stock: 4 });
      expect(v.blank_id).not.toBeNull();
      expect(v.images).toEqual(product.images);
    }
  });

  it("keeps the same colour and size from another garment", async () => {
    const tee = `Tee ${randomUUID().slice(0, 6)}`;
    const hoodie = `Hoodie ${randomUUID().slice(0, 6)}`;
    await saveGarment(garmentBody(tee, ["Black"]));
    await saveGarment(garmentBody(hoodie, ["Black"]));
    const product = await printProduct();

    const first = await generate(product.id, {
      garment: tee,
      selling_price: 2500,
    });
    expect(first.status).toBe(201);
    expect(first.body.data).toEqual({ created: 3, skipped: 0 });

    const second = await generate(product.id, {
      garment: hoodie,
      selling_price: 3200,
    });
    expect(second.status).toBe(201);
    expect(second.body.data).toEqual({ created: 3, skipped: 0 });

    const list = await http()
      .get(`/api/v1/admin/products/${product.id}/variants`)
      .set("Cookie", admin);
    const variants = list.body.data as {
      option_combination_key: string;
      options: { name: string; value: string }[];
    }[];
    expect(variants).toHaveLength(6);
    expect(
      variants.filter((variant) =>
        variant.options.some(
          (option) => option.name === "Garment" && option.value === hoodie,
        ),
      ),
    ).toHaveLength(3);
    expect(
      new Set(variants.map((variant) => variant.option_combination_key)).size,
    ).toBe(6);
  });

  it("skips blanks the product has, and keeps its default", async () => {
    const garment = `Tee ${randomUUID().slice(0, 6)}`;
    await saveGarment(garmentBody(garment, ["Black"]));
    const { product } = await makeVariant(db);

    let res = await generate(product.id, { garment, selling_price: 3000 });
    expect(res.body.data).toEqual({ created: 3, skipped: 0 });
    // The garment gains a colour: only its new blanks are made.
    await saveGarment(garmentBody(garment, ["Black", "Navy"]));
    res = await generate(product.id, { garment, selling_price: 3000 });
    expect(res.body.data).toEqual({ created: 3, skipped: 3 });

    const { rows } = await db.query(
      "SELECT is_default, selling_price FROM product_variants WHERE product_id = $1",
      [product.id],
    );
    expect(rows).toHaveLength(7);
    expect(rows.filter((r) => r.is_default)).toHaveLength(1);
  });

  it("needs a selling price, and does not use the blank's purchase cost", async () => {
    const garment = `Tee ${randomUUID().slice(0, 6)}`;
    await saveGarment(garmentBody(garment, ["Black"]));
    const product = await printProduct();
    const missing = await generate(product.id, { garment });
    expect(missing.status).toBe(400);
    expect(missing.body.errors[0].field).toBe("selling_price");

    const res = await generate(product.id, { garment, selling_price: 2500 });
    expect(res.status).toBe(201);
    const list = await http()
      .get(`/api/v1/admin/products/${product.id}/variants`)
      .set("Cookie", admin);
    for (const variant of list.body.data as { selling_price: number }[]) {
      expect(variant.selling_price).toBe(2500);
    }
  });

  it("prices each blank on its own", async () => {
    const garment = `Tee ${randomUUID().slice(0, 6)}`;
    await saveGarment(garmentBody(garment, ["Black"]));
    const product = await printProduct();
    const blanks = (
      await http().get("/api/v1/admin/blanks").set("Cookie", admin)
    ).body.data as { id: string; garment: string | null }[];
    const mine = blanks.filter(
      (blank) => blank.garment?.toLowerCase() === garment.toLowerCase(),
    );
    expect(mine.length).toBeGreaterThan(1);

    const missing = await generate(product.id, {
      garment,
      prices: [{ blank_id: mine[0]!.id, selling_price: 2100 }],
    });
    expect(missing.status).toBe(400);

    const prices = mine.map((blank, i) => ({
      blank_id: blank.id,
      selling_price: 2000 + i * 100,
    }));
    const res = await generate(product.id, { garment, prices });
    expect(res.status).toBe(201);
    expect(res.body.data.created).toBe(mine.length);

    const list = await http()
      .get(`/api/v1/admin/products/${product.id}/variants`)
      .set("Cookie", admin);
    const variants = list.body.data as {
      blank_id: string;
      selling_price: number;
    }[];
    for (const price of prices) {
      expect(
        variants.find((variant) => variant.blank_id === price.blank_id)
          ?.selling_price,
      ).toBe(price.selling_price);
    }
  });

  it("makes only the blanks that were chosen", async () => {
    const garment = `Tee ${randomUUID().slice(0, 6)}`;
    await saveGarment({
      ...garmentBody(garment, ["Black"]),
      options: [
        { name: "Colour", type: "color", values: ["Black"] },
        { name: "Size", type: "text", values: ["S", "M"] },
      ],
    });
    const product = await printProduct();
    const blanks = (
      await http().get("/api/v1/admin/blanks").set("Cookie", admin)
    ).body.data as {
      id: string;
      garment: string | null;
      options: { name: string; value: string }[];
    }[];
    const mine = blanks.filter(
      (blank) => blank.garment?.toLowerCase() === garment.toLowerCase(),
    );
    const small = mine.find((blank) =>
      blank.options.some((option) => option.value === "S"),
    );
    expect(small).toBeDefined();

    const foreign = await generate(product.id, {
      garment,
      selling_price: 2500,
      blank_ids: [randomUUID()],
    });
    expect(foreign.status).toBe(400);
    expect(foreign.body.errors[0].field).toBe("blank_ids");

    const res = await generate(product.id, {
      garment,
      prices: [{ blank_id: small!.id, selling_price: 2700 }],
      blank_ids: [small!.id],
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ created: 1, skipped: 0 });

    const list = await http()
      .get(`/api/v1/admin/products/${product.id}/variants`)
      .set("Cookie", admin);
    const variants = list.body.data as {
      blank_id: string;
      selling_price: number;
    }[];
    expect(variants).toHaveLength(1);
    expect(variants[0]).toMatchObject({
      blank_id: small!.id,
      selling_price: 2700,
    });
  });

  it("404s an unknown garment", async () => {
    const product = await printProduct();
    const res = await generate(product.id, {
      garment: "Nope",
      selling_price: 2500,
    });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("GARMENT_NOT_FOUND");
  });
});

describe("PUT /admin/blanks/garments/size-guide", () => {
  const url = "https://images.test/tee-chart.png";
  const put = (body: unknown, cookie = admin) =>
    http()
      .put("/api/v1/admin/blanks/garments/size-guide")
      .set("Cookie", cookie)
      .send(body as object);

  it("saves a garment chart, and the product page sees it", async () => {
    const garment = `Tee ${randomUUID().slice(0, 6)}`;
    await saveGarment(garmentBody(garment));
    const product = await printProduct();
    await generate(product.id, { garment, selling_price: 2500 });

    const res = await put({ garment, size_guide_url: url });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      message: "Size guide updated",
      data: { garment, size_guide_url: url },
    });

    const list = await http()
      .get("/api/v1/admin/blanks/garments")
      .set("Cookie", admin);
    expect(list.body.data).toContainEqual({
      garment,
      blank_count: 6,
      size_guide_url: url,
    });

    const page = await http().get(`/api/v1/products/${product.slug}`);
    expect(page.status).toBe(200);
    for (const variant of page.body.data.variants) {
      expect(variant.size_guide_url).toBe(url);
    }
  });

  it("goes back to the store default with null", async () => {
    const garment = `Tee ${randomUUID().slice(0, 6)}`;
    await saveGarment(garmentBody(garment));
    await put({ garment, size_guide_url: url });
    const res = await put({ garment, size_guide_url: null });
    expect(res.status).toBe(200);
    expect(res.body.data.size_guide_url).toBeNull();
  });

  it("404s a garment with no blanks", async () => {
    const res = await put({
      garment: "Nope",
      size_guide_url: url,
    });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("GARMENT_NOT_FOUND");
  });

  it("refuses anything but an https URL", async () => {
    const garment = `Tee ${randomUUID().slice(0, 6)}`;
    await saveGarment(garmentBody(garment));
    for (const size_guide_url of ["http://example.com/a.png", "not a url", 5]) {
      const res = await put({ garment, size_guide_url });
      expect(res.status).toBe(400);
      expect(res.body.errors[0].field).toBe("size_guide_url");
    }
  });

  it("is for admins only", async () => {
    const garment = `Tee ${randomUUID().slice(0, 6)}`;
    await saveGarment(garmentBody(garment));
    const { cookie } = await signIn(db, cfg);
    expect((await put({ garment, size_guide_url: url }, cookie)).status).toBe(
      403,
    );
  });
});

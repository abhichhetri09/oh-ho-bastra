import { describe, expect, it } from "vitest";
import { createBlank } from "../src/db/gen";
import { makeVariant, setupCheckoutApp } from "./checkout-helpers";
import { cookieFor, makeUser } from "./helpers";

const { http, db, cfg } = setupCheckoutApp();

const IMG = "https://res.cloudinary.com/x/image/upload/a.jpg";
let blankId = "";
const body = (properties?: unknown) => ({
  blank_id: blankId,
  images: [IMG],
  image_public_ids: ["a"],
  selling_price: 2500,
  is_default: false,
  is_active: true,
  ...(properties !== undefined && { properties }),
});

describe("PUT variant: options", () => {
  it("changes a variant's size and colour, and refuses a clash", async () => {
    const admin = cookieFor(cfg, await makeUser(db, { role: "admin" }));
    const { product, variant } = await makeVariant(db);
    blankId = (await createBlank(db, {
      name: "Black tee",
      stock: 5,
      price: null,
      unit_cost: null,
      garment: null,
      options: null,
    }))!.id;
    const url = `/api/v1/admin/products/${product.id}/variants`;

    let res = await http()
      .put(`${url}/${variant.id}`)
      .set("Cookie", admin)
      .send(
        body([
          { name: "Size", value: "L", type: "text" },
          { name: "Color", value: "Black", type: "color" },
        ]),
      );
    if (res.status !== 200) console.log(res.status, res.body);
    expect(res.status).toBe(200);
    expect(res.body.data.option_combination_key).toBe("Color=Black|Size=L");

    const list = await http().get(url).set("Cookie", admin);
    expect(list.body.data[0].options).toEqual([
      { name: "Color", value: "Black", type: "color", hex: null },
      { name: "Size", value: "L", type: "text", hex: null },
    ]);

    // Leaving properties out keeps them.
    res = await http()
      .put(`${url}/${variant.id}`)
      .set("Cookie", admin)
      .send(body());
    expect(res.body.data.option_combination_key).toBe("Color=Black|Size=L");

    const other = await http()
      .post(url)
      .set("Cookie", admin)
      .send({
        ...body([{ name: "Size", value: "M", type: "text" }]),
        stock: 1,
      });
    expect(other.status).toBe(201);
    res = await http()
      .put(`${url}/${other.body.data.id}`)
      .set("Cookie", admin)
      .send(
        body([
          { name: "Size", value: "L", type: "text" },
          { name: "Color", value: "Black", type: "color" },
        ]),
      );
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("VARIANT_ALREADY_EXISTS");
  });
});

describe("PUT variant price", () => {
  it("sets the price, and keeps it above an offer", async () => {
    const admin = cookieFor(cfg, await makeUser(db, { role: "admin" }));
    const { product, variant } = await makeVariant(db, { price: 2500 });
    const url = `/api/v1/admin/products/${product.id}/variants/${variant.id}/price`;

    let res = await http()
      .put(url)
      .set("Cookie", admin)
      .send({ selling_price: 3400 });
    if (res.status !== 200) console.log("price", res.status, res.body, url);
    expect(res.status).toBe(200);
    expect(res.body.data.selling_price).toBe(3400);

    await db.query(
      "UPDATE product_variants SET offer_price = 3000 WHERE id = $1",
      [variant.id],
    );
    res = await http()
      .put(url)
      .set("Cookie", admin)
      .send({ selling_price: 2900 });
    expect(res.status).toBe(400);
    expect(res.body.errors[0].field).toBe("selling_price");
  });
});

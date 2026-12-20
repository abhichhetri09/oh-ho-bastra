import { beforeEach, describe, expect, it } from "vitest";
import { fakeCloudinary, setupTestApp, signIn } from "./helpers";

const cloudinary = fakeCloudinary();
const { http, db, cfg } = setupTestApp({ cloudinary });

const IMG =
  "https://res.cloudinary.com/test-cloud/image/upload/v1/ohhobastra/products/";

let admin = "";
beforeEach(async () => {
  admin = (await signIn(db, cfg, "admin")).cookie;
  cloudinary.deleted.length = 0;
});

const slideBody = (over: Record<string, unknown> = {}) => ({
  image: `${IMG}banner.jpg`,
  image_public_id: "ohhobastra/products/banner",
  title: "Custom print",
  body: "Send your art, we print it.",
  href: "/categories/custom-print",
  is_active: true,
  ...over,
});

const asAdmin = () => ({ Cookie: admin });

describe("home slides", () => {
  it("starts empty, then lists active slides in order", async () => {
    expect((await http().get("/api/v1/slides")).body.data).toEqual([]);

    const first = await http()
      .post("/api/v1/admin/slides")
      .set(asAdmin())
      .send(slideBody({ title: "Offer" }));
    expect(first.status).toBe(201);

    const hidden = await http()
      .post("/api/v1/admin/slides")
      .set(asAdmin())
      .send(
        slideBody({
          title: "Hidden",
          image: `${IMG}hidden.jpg`,
          image_public_id: "ohhobastra/products/hidden",
          is_active: false,
        }),
      );
    expect(hidden.status).toBe(201);

    const pub = await http().get("/api/v1/slides");
    expect(pub.status).toBe(200);
    expect(pub.body.data).toEqual([
      {
        id: first.body.data.id,
        image: `${IMG}banner.jpg`,
        title: "Offer",
        body: "Send your art, we print it.",
        href: "/categories/custom-print",
      },
    ]);

    const all = await http().get("/api/v1/admin/slides").set(asAdmin());
    expect(all.body.data.map((s: { title: string }) => s.title)).toEqual([
      "Offer",
      "Hidden",
    ]);
  });

  it("reorders, updates and deletes", async () => {
    const a = (
      await http()
        .post("/api/v1/admin/slides")
        .set(asAdmin())
        .send(slideBody({ title: "A" }))
    ).body.data;
    const b = (
      await http()
        .post("/api/v1/admin/slides")
        .set(asAdmin())
        .send(
          slideBody({
            title: "B",
            image: `${IMG}b.jpg`,
            image_public_id: "ohhobastra/products/b",
          }),
        )
    ).body.data;

    const ordered = await http()
      .put("/api/v1/admin/slides/order")
      .set(asAdmin())
      .send({ ids: [b.id, a.id] });
    expect(ordered.status).toBe(200);
    expect(ordered.body.data.map((s: { id: string }) => s.id)).toEqual([
      b.id,
      a.id,
    ]);

    const saved = await http()
      .put(`/api/v1/admin/slides/${a.id}`)
      .set(asAdmin())
      .send(
        slideBody({
          title: "Sale",
          image: `${IMG}sale.jpg`,
          image_public_id: "ohhobastra/products/sale",
        }),
      );
    expect(saved.status).toBe(200);
    expect(saved.body.data.title).toBe("Sale");
    expect(cloudinary.deleted).toEqual(["ohhobastra/products/banner"]);

    const gone = await http()
      .delete(`/api/v1/admin/slides/${b.id}`)
      .set(asAdmin());
    expect(gone.status).toBe(200);
    expect(cloudinary.deleted).toContain("ohhobastra/products/b");
    expect(
      (await http().get("/api/v1/admin/slides").set(asAdmin())).body.data,
    ).toHaveLength(1);
  });

  it("rejects a foreign picture, a bad order and a ninth slide", async () => {
    const bad = await http()
      .post("/api/v1/admin/slides")
      .set(asAdmin())
      .send(slideBody({ image: "https://example.com/x.jpg" }));
    expect(bad.status).toBe(400);

    const created = [];
    for (let i = 0; i < 8; i++) {
      const res = await http()
        .post("/api/v1/admin/slides")
        .set(asAdmin())
        .send(
          slideBody({
            title: `Slide ${i}`,
            image: `${IMG}s${i}.jpg`,
            image_public_id: `ohhobastra/products/s${i}`,
          }),
        );
      expect(res.status).toBe(201);
      created.push(res.body.data.id);
    }
    const ninth = await http()
      .post("/api/v1/admin/slides")
      .set(asAdmin())
      .send(slideBody({ title: "Ninth" }));
    expect(ninth.status).toBe(409);
    expect(ninth.body.code).toBe("SLIDES_FULL");

    const order = await http()
      .put("/api/v1/admin/slides/order")
      .set(asAdmin())
      .send({ ids: created.slice(0, 3) });
    expect(order.status).toBe(400);
    expect(order.body.code).toBe("INVALID_SLIDE_ORDER");
  });

  it("keeps slides behind the admin role", async () => {
    expect((await http().get("/api/v1/admin/slides")).status).toBe(401);
    const customer = (await signIn(db, cfg, "customer")).cookie;
    expect(
      (
        await http()
          .post("/api/v1/admin/slides")
          .set({ Cookie: customer })
          .send(slideBody())
      ).status,
    ).toBe(403);
  });
});

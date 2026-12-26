import { describe, expect, it } from "vitest";
import { deletableImages } from "../src/catalog-admin/products";
import { R2Client } from "../src/services/r2";

const KEY = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";

describe("R2Client", () => {
  it("refuses missing credentials", () => {
    expect(
      () =>
        new R2Client("acct", "", "secret", "bucket", "https://images.example"),
    ).toThrow("missing required credentials");
  });

  it("presigns a PUT into the product folder", async () => {
    const r2 = new R2Client(
      "acct",
      "key-123",
      "secret-xyz",
      "ohhobastra",
      "https://images.example",
    );
    const ticket = await r2.createUpload("image/jpeg");
    expect(ticket.content_type).toBe("image/jpeg");
    expect(ticket.expires_in).toBe(3600);
    expect(ticket.public_id).toMatch(
      /^ohhobastra\/products\/[0-9a-f-]{36}\.jpg$/,
    );
    expect(ticket.url).toBe(`https://images.example/${ticket.public_id}`);
    expect(ticket.upload_url).toContain("ohhobastra");
    expect(ticket.upload_url).toContain(ticket.public_id);
    expect(ticket.upload_url).toContain("X-Amz-Signature=");
  });

  it("owns only its own product uploads", () => {
    const r2 = new R2Client(
      "acct",
      "k",
      "s",
      "bucket",
      "https://images.example",
    );
    const id = `ohhobastra/products/${KEY}.jpg`;
    const own = `https://images.example/${id}`;
    const cases: [string, string, boolean][] = [
      [own, id, true],
      // another host, even with a key that exists on ours
      [`https://cdn.example/${id}`, id, false],
      [`https://images.example.evil/${id}`, id, false],
      [`https://example.com/https://images.example/${id}`, id, false],
      // our URL, but a key that isn't its own or isn't an upload of ours
      [own, `ohhobastra/products/${KEY}.png`, false],
      [own, "ohhobastra/products/a", false],
      ["https://images.example/brand/logo.png", "brand/logo.png", false],
      [own, "", false],
    ];
    for (const [url, publicId, want] of cases) {
      expect(r2.owns(url, publicId), `owns(${url}, ${publicId})`).toBe(want);
    }
  });
});

describe("deletableImages", () => {
  it("picks our own, unordered uploads once each", () => {
    const r2 = new R2Client(
      "acct",
      "k",
      "s",
      "bucket",
      "https://images.example",
    );
    const a = `ohhobastra/products/${KEY}.jpg`;
    const b = "ohhobastra/products/b1b2c3d4-e5f6-7890-abcd-ef1234567890.jpg";
    const c = "ohhobastra/products/c1b2c3d4-e5f6-7890-abcd-ef1234567890.jpg";
    const images = [
      { url: `https://images.example/${a}`, public_id: a },
      { url: `https://images.example/${b}`, public_id: b },
      // a variant reusing the product's photo
      { url: `https://images.example/${a}`, public_id: a },
      // shown on a past order
      { url: `https://images.example/${c}`, public_id: c },
      // not one of our uploads
      {
        url: "https://cdn.example/samples/d.jpg",
        public_id: "samples/d",
      },
    ];
    expect(
      deletableImages(r2, images, [`https://images.example/${c}`]),
    ).toEqual([a, b]);
    expect(deletableImages(null, images, [])).toBeNull();
  });
});

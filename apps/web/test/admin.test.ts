import { describe, expect, test } from "bun:test";
import type { CategoryNode } from "@repo/types";
import { withoutErrors } from "@/lib/forms";
import {
  categoryPath,
  orderTree,
  subtreeIds,
} from "@/modules/admin/lib/categories";
import type { AdminCoupon } from "@repo/types";
import {
  couponStatus,
  couponsPage,
  couponUses,
  couponValue,
  couponValues,
  couponWindow,
  EMPTY_COUPON,
  parseCouponValues,
} from "@/modules/admin/lib/coupons";
import { fromLocalInput, toLocalInput } from "@/modules/admin/lib/datetime";
import {
  adminProductsQuery,
  adminProductsSearch,
  EMPTY_FILTERS,
  pageWindow,
  parseAdminProductFilters,
} from "@/modules/admin/lib/filters";
import {
  adminOrdersQuery,
  adminCustomersQuery,
  adminCustomersSearch,
  adminUsersQuery,
  adminUsersSearch,
  adminCouponsQuery,
  adminCouponsSearch,
  adminReferralsQuery,
  adminReferralsSearch,
  adminOrdersSearch,
  adminReviewsQuery,
  adminReviewsSearch,
  adminEmailsSearch,
  adminOrdersExportQuery,
  EMPTY_ORDER_FILTERS,
  adminInventoryQuery,
  adminInventorySearch,
  parseAdminCustomerFilters,
  parseAdminUserFilters,
  parseAdminCouponFilters,
  parseAdminReferralFilters,
  parseAdminEmailFilters,
  parseAdminInventoryFilters,
  parseAdminOrderFilters,
  parseAdminReviewFilters,
} from "@/modules/admin/lib/order-filters";
import {
  parsePercent,
  salePreview,
  salePrice,
  saleSummary,
  saleTarget,
} from "@/modules/admin/lib/sale";
import { move, rejectImage } from "@/modules/admin/lib/upload";

describe("admin product filters", () => {
  test("parse search params, falling back on junk", () => {
    expect(parseAdminProductFilters({})).toEqual(EMPTY_FILTERS);
    expect(
      parseAdminProductFilters({
        page: "3",
        q: "  linen ",
        status: "inactive",
        category: "tops",
        blank: "low",
      }),
    ).toEqual({
      ...EMPTY_FILTERS,
      page: 3,
      q: "linen",
      status: "inactive",
      category: "tops",
      blank: "low",
    });
    expect(parseAdminProductFilters({ page: "-1", status: "deleted" })).toEqual(
      EMPTY_FILTERS,
    );
    expect(parseAdminProductFilters({ blank: "full" }).blank).toBe("");
    expect(parseAdminProductFilters({ blank: "unlinked" }).blank).toBe(
      "unlinked",
    );
    expect(parseAdminProductFilters({ page: "2.5" }).page).toBe(1);
    expect(parseAdminProductFilters({ q: ["a", "b"] }).q).toBe("a");
  });

  test("query and URL leave out defaults", () => {
    expect(adminProductsQuery(EMPTY_FILTERS)).toEqual({ page: 1 });
    expect(adminProductsSearch(EMPTY_FILTERS)).toBe("");
    const f = {
      ...EMPTY_FILTERS,
      page: 2,
      q: "wool coat",
      status: "active" as const,
      blank: "unlinked" as const,
    };
    expect(adminProductsQuery(f)).toEqual({
      page: 2,
      q: "wool coat",
      status: "active",
      blank: "unlinked",
    });
    expect(adminProductsSearch(f)).toBe(
      "?q=wool+coat&status=active&blank=unlinked&page=2",
    );
    const sorted = { ...f, sort: "price" as const, dir: "asc" as const };
    expect(adminProductsQuery(sorted)).toMatchObject({
      sort: "price",
      dir: "asc",
    });
    expect(
      parseAdminProductFilters(
        Object.fromEntries(new URLSearchParams(adminProductsSearch(sorted))),
      ),
    ).toEqual(sorted);
    expect(parseAdminProductFilters({ sort: "colour" }).sort).toBe("");
    // a round trip gives the same filters
    const params = Object.fromEntries(
      new URLSearchParams(adminProductsSearch(f)),
    );
    expect(parseAdminProductFilters(params)).toEqual(f);
  });

  test("page window", () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(1, 3)).toEqual([1, 2, 3]);
    expect(pageWindow(5, 10)).toEqual([1, null, 4, 5, 6, null, 10]);
    expect(pageWindow(1, 10)).toEqual([1, 2, null, 10]);
    expect(pageWindow(10, 10)).toEqual([1, null, 9, 10]);
    // a gap of one page shows the page
    expect(pageWindow(4, 10)).toEqual([1, 2, 3, 4, 5, null, 10]);
    expect(pageWindow(7, 10)).toEqual([1, null, 6, 7, 8, 9, 10]);
  });
});

const node = (
  id: string,
  name: string,
  parent_id: string | null,
  depth: number,
): CategoryNode => ({
  id,
  name,
  slug: name.toLowerCase(),
  parent_id,
  depth,
  show_in_nav: true,
  created_at: "2026-10-10T00:00:00Z",
  updated_at: "2026-10-10T00:00:00Z",
});

// As the API sends them: parents before children, not grouped.
const nodes = [
  node("h", "Home", null, 0),
  node("c", "Clothing", null, 0),
  node("t", "Tops", "c", 1),
  node("k", "Kitchen", "h", 1),
  node("b", "Bottoms", "c", 1),
  node("s", "Shirts", "t", 2),
];

describe("category tree", () => {
  test("orders each parent before its children, A–Z", () => {
    expect(orderTree(nodes).map((n) => n.name)).toEqual([
      "Clothing",
      "Bottoms",
      "Tops",
      "Shirts",
      "Home",
      "Kitchen",
    ]);
  });

  test("subtree and path", () => {
    expect([...subtreeIds(nodes, "c")].sort()).toEqual(["b", "c", "s", "t"]);
    expect([...subtreeIds(nodes, "s")]).toEqual(["s"]);
    expect(categoryPath(nodes, "s")).toBe("Clothing / Tops / Shirts");
    expect(categoryPath(nodes, "missing")).toBe("");
  });
});

describe("admin helpers", () => {
  test("move", () => {
    expect(move(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(move(["a", "b", "c"], 2, 1)).toEqual(["a", "c", "b"]);
    expect(move(["a", "b"], 0, -1)).toEqual(["a", "b"]);
  });

  test("rejectImage", () => {
    const file = (type: string, size: number) =>
      new File([new Uint8Array(size)], "photo", { type });
    expect(rejectImage(file("image/jpeg", 10))).toBeNull();
    expect(rejectImage(file("image/gif", 10))).toContain("isn't");
    expect(rejectImage(file("image/png", 11 * 1024 * 1024))).toContain("10 MB");
  });

  test("datetime-local round trip", () => {
    const iso = "2026-10-12T18:30:00.000Z";
    expect(fromLocalInput(toLocalInput(iso))).toBe(iso);
    expect(toLocalInput(null)).toBe("");
    expect(fromLocalInput("")).toBeUndefined();
    expect(fromLocalInput("nonsense")).toBeUndefined();
  });

  test("withoutErrors", () => {
    const errors = { name: "Enter a name", price: "Enter a price" };
    expect(withoutErrors(errors, "name")).toEqual({ price: "Enter a price" });
    // unchanged errors keep their identity (no re-render)
    expect(withoutErrors(errors, "stock")).toBe(errors);
  });
});

describe("mass sale", () => {
  test("prices round half up like the API, and skip what it skips", () => {
    expect(salePrice(2500, 20)).toBe(2000);
    expect(salePrice(2999, 15)).toBe(2549); // 2549.15
    expect(salePrice(250, 5)).toBe(238); // 237.5
    expect(salePrice(1, 5)).toBeNull(); // rounds back to the full price
    expect(salePrice(2, 90)).toBeNull(); // rounds to nothing
  });

  test("the preview line", () => {
    expect(salePreview(20, 2500)).toBe("20% off — €25.00 → €20.00");
    expect(salePreview(5, 1)).toBe("5% off — €0.01 is too low to discount");
  });

  test("parsePercent takes 1 to 90", () => {
    expect(parsePercent("20")).toBe(20);
    expect(parsePercent(" 90 ")).toBe(90);
    for (const bad of ["", "0", "91", "12.5", "-5", "abc", "100"]) {
      expect(parsePercent(bad)).toBeNull();
    }
  });

  test("the target for each scope", () => {
    const picks = {
      productIds: ["a", "b"],
      categoryId: "c",
      includeSubcategories: false,
    };
    expect(saleTarget("selected", picks)).toEqual({ product_ids: ["a", "b"] });
    expect(saleTarget("category", picks)).toEqual({
      category_id: "c",
      include_subcategories: false,
    });
    expect(saleTarget("all", picks)).toEqual({ all: true });
    const none = { ...picks, productIds: [], categoryId: "" };
    expect(saleTarget("selected", none)).toBeNull();
    expect(saleTarget("category", none)).toBeNull();
  });

  test("the toast", () => {
    expect(saleSummary({ products: 3, variants: 12 }, false)).toBe(
      "3 products (12 variants) put on sale",
    );
    expect(saleSummary({ products: 1, variants: 1 }, true)).toBe(
      "Sale ended on 1 product (1 variant)",
    );
    expect(saleSummary({ products: 0, variants: 0 }, true)).toBe(
      "Nothing was on sale there.",
    );
  });
});

describe("admin order and review filters", () => {
  test("orders: parse, query and URL", () => {
    expect(parseAdminOrderFilters({})).toEqual(EMPTY_ORDER_FILTERS);
    const f = parseAdminOrderFilters({
      status: "paid",
      q: " OHB-1042 ",
      page: "2",
    });
    expect(f).toEqual({
      ...EMPTY_ORDER_FILTERS,
      page: 2,
      q: "OHB-1042",
      status: "paid",
    });
    expect(adminOrdersQuery(f)).toEqual({
      page: 2,
      q: "OHB-1042",
      status: "paid",
    });
    expect(adminOrdersSearch(f)).toBe("?status=paid&q=OHB-1042&page=2");
    expect(parseAdminOrderFilters({ status: "lost" }).status).toBe("");
    expect(adminOrdersSearch(parseAdminOrderFilters({}))).toBe("");
  });

  test("orders: dates and sort", () => {
    const f = parseAdminOrderFilters({
      from: "2026-10-01",
      to: "2026-10-12",
      sort: "total",
      dir: "asc",
    });
    expect(adminOrdersQuery(f)).toEqual({
      page: 1,
      from: "2026-10-01",
      to: "2026-10-12",
      sort: "total",
      dir: "asc",
    });
    expect(adminOrdersExportQuery(f)).not.toHaveProperty("page");
    expect(adminOrdersSearch(f)).toBe(
      "?from=2026-10-01&to=2026-10-12&sort=total&dir=asc",
    );
    const junk = parseAdminOrderFilters({
      from: "12/10/2026",
      sort: "email",
      dir: "up",
    });
    expect([junk.from, junk.sort, junk.dir]).toEqual(["", "", "desc"]);
  });

  test("orders: one customer's, by user ID only", () => {
    const id = "A13B1D37-6A2B-4E5C-9CAE-857134921FA5";
    const f = parseAdminOrderFilters({ customer: id, page: "1" });
    expect(f.customer).toBe(id.toLowerCase());
    expect(adminOrdersQuery(f)).toEqual({
      page: 1,
      customer: id.toLowerCase(),
    });
    expect(adminOrdersSearch(f)).toBe(`?customer=${id.toLowerCase()}`);
    expect(parseAdminOrderFilters({ customer: "1; drop" }).customer).toBe("");
  });

  test("inventory: parse, query and URL", () => {
    const f = parseAdminInventoryFilters({
      stock: "low",
      q: "boot",
      category: "shoes",
      hidden: "true",
      page: "2",
    });
    expect(f).toEqual({
      page: 2,
      q: "boot",
      stock: "low",
      category: "shoes",
      hidden: true,
      sort: "",
      dir: "desc",
    });
    expect(adminInventoryQuery(f)).toEqual({
      page: 2,
      q: "boot",
      stock: "low",
      category: "shoes",
      hidden: true,
    });
    expect(adminInventorySearch(f)).toBe(
      "?stock=low&q=boot&category=shoes&hidden=true&page=2",
    );
    const junk = parseAdminInventoryFilters({ stock: "lots", hidden: "1" });
    expect(junk.stock).toBe("");
    expect(junk.hidden).toBe(false);
    expect(adminInventorySearch(junk)).toBe("");
  });

  test("emails: parse and URL", () => {
    expect(parseAdminEmailFilters({ status: "failed" })).toEqual({
      page: 1,
      status: "failed",
    });
    expect(parseAdminEmailFilters({ status: "bounced" }).status).toBe("");
    expect(adminEmailsSearch({ page: 2, status: "sent" })).toBe(
      "?status=sent&page=2",
    );
  });

  test("customers: parse, query and URL", () => {
    const f = parseAdminCustomerFilters({ q: " ada ", page: "3" });
    expect(f).toEqual({ page: 3, q: "ada", sort: "", dir: "desc" });
    expect(adminCustomersQuery(f)).toEqual({ page: 3, q: "ada" });
    expect(adminCustomersSearch(f)).toBe("?q=ada&page=3");
    expect(adminCustomersSearch(parseAdminCustomerFilters({}))).toBe("");
  });

  test("users: parse, query and URL", () => {
    const f = parseAdminUserFilters({
      q: " ada ",
      page: "2",
      sort: "name",
      dir: "asc",
    });
    expect(f).toEqual({ page: 2, q: "ada", sort: "name", dir: "asc" });
    expect(adminUsersQuery(f)).toEqual({
      page: 2,
      q: "ada",
      sort: "name",
      dir: "asc",
    });
    expect(adminUsersSearch(f)).toBe("?q=ada&sort=name&dir=asc&page=2");
    expect(adminUsersSearch(parseAdminUserFilters({}))).toBe("");
    expect(parseAdminUserFilters({ sort: "email" }).sort).toBe("");
  });

  test("coupons: parse, query and URL", () => {
    const f = parseAdminCouponFilters({
      q: " SAVE ",
      page: "2",
      sort: "code",
      dir: "asc",
    });
    expect(f).toEqual({ page: 2, q: "SAVE", sort: "code", dir: "asc" });
    expect(adminCouponsQuery(f)).toEqual({
      page: 2,
      q: "SAVE",
      sort: "code",
      dir: "asc",
    });
    expect(adminCouponsSearch(f)).toBe("?q=SAVE&sort=code&dir=asc&page=2");
    expect(adminCouponsSearch(parseAdminCouponFilters({}))).toBe("");
  });

  test("referrals: parse, query and URL", () => {
    const f = parseAdminReferralFilters({ q: " rita ", sort: "credit" });
    expect(f).toEqual({ page: 1, q: "rita", sort: "credit", dir: "desc" });
    expect(adminReferralsQuery(f)).toEqual({
      page: 1,
      q: "rita",
      sort: "credit",
      dir: "desc",
    });
    expect(adminReferralsSearch(f)).toBe("?q=rita&sort=credit&dir=desc");
    expect(adminReferralsSearch(parseAdminReferralFilters({}))).toBe("");
  });

  test("reviews: parse, query and URL", () => {
    const f = parseAdminReviewFilters({ status: "hidden", rating: "1" });
    expect(f).toEqual({ page: 1, status: "hidden", rating: 1 });
    expect(adminReviewsQuery(f)).toEqual({
      page: 1,
      status: "hidden",
      rating: 1,
    });
    expect(adminReviewsSearch(f)).toBe("?status=hidden&rating=1");
    expect(parseAdminReviewFilters({ rating: "6", status: "x" })).toEqual({
      page: 1,
      status: "",
      rating: null,
    });
  });
});

describe("admin coupons", () => {
  const coupon = (over: Partial<AdminCoupon> = {}): AdminCoupon => ({
    id: "c1",
    code: "SUMMER10",
    kind: "percent",
    value: 10,
    min_subtotal: 0,
    starts_at: null,
    ends_at: null,
    max_redemptions: null,
    once_per_customer: false,
    is_active: true,
    created_at: "2026-10-01T00:00:00Z",
    updated_at: "2026-10-01T00:00:00Z",
    redemptions: 0,
    ...over,
  });
  const now = new Date("2026-10-10T12:00:00Z");

  test("status, as the API checks a code", () => {
    expect(couponStatus(coupon(), now)).toBe("active");
    expect(couponStatus(coupon({ is_active: false }), now)).toBe("off");
    expect(
      couponStatus(coupon({ starts_at: "2026-10-11T00:00:00Z" }), now),
    ).toBe("scheduled");
    expect(couponStatus(coupon({ ends_at: "2026-10-10T12:00:00Z" }), now)).toBe(
      "expired",
    );
    expect(
      couponStatus(coupon({ max_redemptions: 3, redemptions: 3 }), now),
    ).toBe("used-up");
    // switched off wins over everything else
    expect(
      couponStatus(
        coupon({ is_active: false, ends_at: "2026-01-01T00:00:00Z" }),
        now,
      ),
    ).toBe("off");
  });

  test("how a coupon reads in the table", () => {
    expect(couponValue(coupon())).toBe("10% off");
    expect(couponValue(coupon({ kind: "fixed", value: 450 }))).toBe(
      "€4.50 off",
    );
    expect(couponWindow(coupon())).toBe("Any time");
    expect(couponWindow(coupon({ starts_at: "2026-11-01T12:00:00Z" }))).toBe(
      "From 1 Nov 2026",
    );
    expect(couponWindow(coupon({ ends_at: "2026-11-30T12:00:00Z" }))).toBe(
      "Until 30 Nov 2026",
    );
    expect(
      couponWindow(
        coupon({
          starts_at: "2026-11-01T12:00:00Z",
          ends_at: "2026-11-30T12:00:00Z",
        }),
      ),
    ).toBe("1 Nov 2026 – 30 Nov 2026");
    expect(couponUses(coupon({ redemptions: 3 }))).toBe("3");
    expect(couponUses(coupon({ redemptions: 3, max_redemptions: 50 }))).toBe(
      "3 / 50",
    );
    expect(couponsPage({ page: "3" })).toBe(3);
    expect(couponsPage({ page: ["0"] })).toBe(1);
    expect(couponsPage({})).toBe(1);
  });

  test("the form's values become the API's body", () => {
    expect(
      parseCouponValues({
        ...EMPTY_COUPON,
        code: " welcome-5 ",
        kind: "fixed",
        amount: "4.50",
        minimum: "30",
        maxUses: "100",
        oncePerCustomer: true,
      }),
    ).toEqual({
      body: {
        code: "WELCOME-5",
        kind: "fixed",
        value: 450,
        min_subtotal: 3000,
        once_per_customer: true,
        is_active: true,
        max_redemptions: 100,
      },
    });
    const iso = "2026-11-01T10:00:00.000Z";
    const parsed = parseCouponValues({
      ...EMPTY_COUPON,
      code: "SALE",
      amount: "20",
      startsAt: toLocalInput(iso),
    });
    expect(parsed.body).toMatchObject({
      kind: "percent",
      value: 20,
      starts_at: iso,
    });
  });

  test("the form says what's wrong by each field", () => {
    expect(
      parseCouponValues({ ...EMPTY_COUPON, code: "x", amount: "abc" }).errors,
    ).toEqual({
      code: "Use 3 to 32 letters, digits, hyphens or underscores",
      value: "Enter a whole percentage, like 10",
    });
    expect(
      parseCouponValues({ ...EMPTY_COUPON, code: "SALE", amount: "150" })
        .errors,
    ).toEqual({ value: "A percentage can be at most 100" });
    expect(
      parseCouponValues({
        ...EMPTY_COUPON,
        code: "SALE",
        kind: "fixed",
        amount: "5",
        minimum: "1.234",
      }).errors,
    ).toEqual({ min_subtotal: "Enter an amount, like 50" });
  });

  test("a coupon's values for editing it, and back", () => {
    const c = coupon({
      kind: "fixed",
      value: 500,
      min_subtotal: 5000,
      ends_at: "2026-12-01T00:00:00.000Z",
      max_redemptions: 10,
      once_per_customer: true,
      is_active: false,
    });
    const values = couponValues(c);
    expect(values).toMatchObject({
      code: "SUMMER10",
      kind: "fixed",
      amount: "5",
      minimum: "50",
      startsAt: "",
      maxUses: "10",
      oncePerCustomer: true,
      isActive: false,
    });
    expect(parseCouponValues(values).body).toEqual({
      code: "SUMMER10",
      kind: "fixed",
      value: 500,
      min_subtotal: 5000,
      ends_at: "2026-12-01T00:00:00.000Z",
      max_redemptions: 10,
      once_per_customer: true,
      is_active: false,
    });
  });
});

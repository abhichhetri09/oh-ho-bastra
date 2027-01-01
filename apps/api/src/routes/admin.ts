import { z } from "zod";
import type { Request, Response } from "express";
import {
  AddAdminBodySchema,
  AnnouncementsBodySchema,
  StoreLogoBodySchema,
  StoreSizeGuideBodySchema,
  BusinessDetailsBodySchema,
  OrderEditBodySchema,
  OrderTrackingBodySchema,
  RefundOrderBodySchema,
  ShipOrderBodySchema,
  ProductCopyBodySchema,
  ReferralBodySchema,
  ReturnDaysBodySchema,
  ShippingBodySchema,
  StoreCornersSchema,
  StoreHeadingFontSchema,
  StoreThemeSchema,
} from "@repo/types";
import { exportCsv } from "../admin/csv";
import {
  orderFilters,
  orderNumber,
  pathNumber,
  runeCount,
  searchQuery,
  trimSpace,
  MAX_SEARCH,
} from "../admin/filters";
import { editOrder } from "../admin/edit-order";
import { respondOrder } from "../admin/order-detail";
import { storeSettings } from "../catalog/settings";
import {
  DEFAULT_STATS_RANGE,
  LOW_STOCK_THRESHOLD,
  periods,
  STATS_RANGES,
  statusCounts,
  type Period,
} from "../admin/stats";
import {
  adminAttention,
  adminCustomerCount,
  adminCustomerReviews,
  adminExportOrders,
  adminFirstPaidDay,
  adminGetCustomer,
  adminGetOrder,
  adminInventory,
  adminInventoryCounts,
  adminListCustomers,
  adminListOrders,
  adminLowStock,
  adminNewCustomers,
  adminOrdersByStatus,
  adminPeriodCogs,
  adminPeriodPurchases,
  adminPeriodTotals,
  adminRecentOrders,
  adminRecentReviews,
  adminSalesByDay,
  adminSearchProducts,
  adminStockValue,
  adminTopProducts,
  countAdminCustomers,
  countAdminOrders,
  countAdmins,
  countRegisteredUsers,
  getUserByEmail,
  getUserByID,
  listAdmins,
  revokeAllUserSessions,
  setUserRole,
  listAddresses,
  setOrderTracking,
  updateAnnouncements,
  updateBusinessDetails,
  updateReferralRule,
  updateProductCopy,
  updateReturnDays,
  updateShippingRule,
  updateStoreLogo,
  updateStoreSizeGuide,
  updateStoreAppearance,
} from "../db/gen";
import type { Order, User } from "../db/gen";
import type { Queryable } from "../db/queryable";
import type { Deps } from "../deps";
import { requireAuth, requireRole } from "../http/middleware";
import {
  checkPageInRange,
  offset,
  parsePage,
  parseSort,
  pathUuid,
  query,
  userId,
} from "../http/params";
import { Refusal } from "../checkout/refusal";
import { fail, internal, ok, paginationMeta } from "../http/response";
import type { Group } from "../http/router";
import { parseBody } from "../http/validate";
import { containsPattern } from "../lib/text";
import { normalizeEmail } from "../auth/session";

// The admin dashboard, orders, customers, inventory and settings
// (internal/handlers/admin, routes/admin.go).

const ORDERS_PAGE_SIZE = 20;
const CUSTOMERS_PAGE_SIZE = 20;
const ADMINS_PAGE_SIZE = 10;
const INVENTORY_PAGE_SIZE = 25;
/** searchLimit is how many of each kind the command palette shows. */
const SEARCH_LIMIT = 5;
/** maxExportRows caps one CSV export; narrow the dates for more. */
const MAX_EXPORT_ROWS = 10_000;

/** customerSorts are the sortable fields and their natural direction. */
const CUSTOMER_SORTS = {
  joined: "desc",
  orders: "desc",
  spend: "desc",
} as const;

/** userSorts are the sortable fields and their natural direction. */
const USER_SORTS = {
  joined: "desc",
  name: "asc",
  role: "asc",
} as const;

const STOCK_LEVELS = ["out", "low", "in"];

/** inventorySorts are the sortable fields and their natural direction. */
const INVENTORY_SORTS = {
  stock: "asc",
  name: "asc",
  sku: "asc",
  price: "asc",
} as const;

/**
 * Go trimmed the theme and checked required before oneof, so a blank theme
 * is "Theme is required" and a number "Theme must be a string". The font
 * and corners are optional: left out (or null, see parseBody) is the
 * theme's own.
 */
const ThemeBody = z.object({
  theme: z.string().trim().min(1).pipe(StoreThemeSchema),
  heading_font: StoreHeadingFontSchema.optional(),
  corners: StoreCornersSchema.optional(),
});

/** A :one row that can't be missing (an aggregate); Go's ErrNoRows was a 500. */
function must<T>(row: T | null): T {
  if (row === null) throw new Error("no rows in result set");
  return row;
}

/** Totals are one period's sales and sign-ups. */
async function totals(db: Queryable, p: Period) {
  const range = { from_time: p.from, to_time: p.to };
  const [sales, customers, costs, purchases] = await Promise.all([
    adminPeriodTotals(db, range),
    adminNewCustomers(db, range),
    adminPeriodCogs(db, range),
    adminPeriodPurchases(db, range),
  ]);
  const { revenue, orders } = must(sales);
  const cogs = must(costs).cogs;
  const gross_profit = revenue - cogs;
  return {
    revenue,
    orders,
    average_order_value: orders > 0 ? Math.trunc(revenue / orders) : 0,
    new_customers: must(customers).count,
    purchases: must(purchases).purchases,
    cogs,
    gross_profit,
    gross_margin: revenue > 0 ? Math.round((gross_profit * 100) / revenue) : 0,
  };
}

const ZERO_TOTALS = {
  revenue: 0,
  orders: 0,
  average_order_value: 0,
  new_customers: 0,
  purchases: 0,
  cogs: 0,
  gross_profit: 0,
  gross_margin: 0,
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Chart days for all time: from the first sale through today, 366 at most. */
async function chartDays(db: Queryable, range: string): Promise<number> {
  if (range !== "all") return STATS_RANGES[range] ?? 30;
  const first = must(await adminFirstPaidDay(db)).day;
  const start = Date.parse(`${first}T00:00:00Z`);
  const today = Date.parse(
    `${new Date().toISOString().slice(0, 10)}T00:00:00Z`,
  );
  const days = Math.round((today - start) / DAY_MS) + 1;
  return Math.min(Math.max(days, 1), 366);
}

export function adminRoutes(api: Group, deps: Deps) {
  const { db, cfg } = deps;
  const admin = api.group("/admin", requireAuth(cfg), requireRole("admin"));

  /**
   * GetStats is the dashboard for ?range= (7d, 30d, 90d or all; 30d by
   * default): sales, purchases and profit against the period before, sales
   * by day, best sellers, orders by status, what needs attention, and the
   * latest orders and reviews. Sales are paid, shipped or delivered orders,
   * dated by payment. All time has no period before it.
   */
  admin.get("/stats", async (req, res) => {
    const range =
      req.query.range === undefined ? DEFAULT_STATS_RANGE : query(req, "range");
    const days = Object.hasOwn(STATS_RANGES, range)
      ? STATS_RANGES[range]
      : undefined;
    if (days === undefined) {
      fail(
        res,
        400,
        "INVALID_QUERY_PARAMETER",
        "range must be 7d, 30d, 90d or all",
      );
      return;
    }
    const allTime = range === "all";
    const { current, previous } = allTime
      ? {
          current: { from: new Date(0), to: periods(new Date(), 1).current.to },
          previous: { from: new Date(0), to: new Date(0) },
        }
      : periods(new Date(), days);
    const bounds = { from_time: current.from, to_time: current.to };
    const span = await chartDays(db, range);
    const [
      cur,
      prev,
      customers,
      series,
      byStatus,
      topProducts,
      attention,
      lowStock,
      recentOrders,
      recentReviews,
      shelf,
    ] = await Promise.all([
      totals(db, current),
      allTime ? Promise.resolve(ZERO_TOTALS) : totals(db, previous),
      adminCustomerCount(db),
      adminSalesByDay(db, span),
      adminOrdersByStatus(db),
      adminTopProducts(db, bounds),
      adminAttention(db),
      adminLowStock(db, LOW_STOCK_THRESHOLD),
      adminRecentOrders(db),
      adminRecentReviews(db),
      adminStockValue(db),
    ]);
    ok(res, 200, "Stats fetched", {
      range,
      current: cur,
      previous: prev,
      customers: must(customers).count,
      series,
      orders_by_status: statusCounts(byStatus),
      top_products: topProducts.map((p) => ({
        ...p,
        profit: p.revenue - p.cogs,
      })),
      needs_attention: must(attention),
      low_stock: lowStock,
      recent_orders: recentOrders.map((o) => ({
        ...o,
        profit: o.total - o.cogs,
      })),
      recent_reviews: recentReviews,
      stock_value: must(shelf).stock_value,
    });
  });

  /**
   * GetCounts is what's waiting: orders by status, paid orders short of
   * stock, failed emails and sold-out variants.
   */
  admin.get("/counts", async (_req, res) => {
    const [byStatus, attention] = await Promise.all([
      adminOrdersByStatus(db),
      adminAttention(db).then(must),
    ]);
    ok(res, 200, "Counts fetched", {
      orders_by_status: statusCounts(byStatus),
      ...attention,
    });
  });

  /**
   * Search finds orders (by number, or a piece of the email), products (by
   * name or SKU, hidden ones too) and customers (by name or email), up to 5
   * of each, for the command palette.
   */
  admin.get("/search", async (req, res) => {
    const q = trimSpace(query(req, "q"));
    if (q === "" || runeCount(q) > MAX_SEARCH) {
      fail(
        res,
        400,
        "INVALID_QUERY_PARAMETER",
        "q must be 1 to 100 characters",
      );
      return;
    }
    const pattern = containsPattern(q);
    const number = orderNumber(q);
    const [orders, products, customers] = await Promise.all([
      adminListOrders(db, {
        status: null,
        number,
        email_pattern: number === null ? pattern : null,
        user_id: null,
        from_date: null,
        to_date: null,
        sort: "",
        dir: "",
        page_offset: 0,
        page_limit: SEARCH_LIMIT,
      }),
      adminSearchProducts(db, pattern),
      adminListCustomers(db, {
        pattern,
        sort: "",
        dir: "",
        page_offset: 0,
        page_limit: SEARCH_LIMIT,
      }),
    ]);
    ok(res, 200, "Search done", { orders, products, customers });
  });

  /**
   * ListInventory is every variant on sale (hidden ones with hidden=true),
   * lowest stock first, filtered by a piece of the product name or SKU, a
   * category with its subcategories and a stock level.
   */
  admin.get("/inventory", async (req, res) => {
    const page = parsePage(req, res);
    if (page === null) return;
    const q = searchQuery(req, res);
    if (q === null) return;
    const pattern = q !== "" ? containsPattern(q) : null;
    const category = query(req, "category") || null;
    let stock: string | null = query(req, "stock");
    if (stock === "") stock = null;
    else if (!STOCK_LEVELS.includes(stock)) {
      fail(res, 400, "INVALID_QUERY_PARAMETER", "stock must be out, low or in");
      return;
    }
    const hiddenParam = query(req, "hidden");
    if (
      hiddenParam !== "" &&
      hiddenParam !== "false" &&
      hiddenParam !== "true"
    ) {
      fail(res, 400, "INVALID_QUERY_PARAMETER", "hidden must be true or false");
      return;
    }
    const hidden = hiddenParam === "true";
    const sort = parseSort(req, res, INVENTORY_SORTS, "stock");
    if (sort === null) return;

    const counts = must(
      await adminInventoryCounts(db, {
        pattern,
        category_slug: category,
        include_hidden: hidden,
        low_threshold: LOW_STOCK_THRESHOLD,
      }),
    );
    const total =
      stock === "out"
        ? counts.out_of_stock
        : stock === "low"
          ? counts.low
          : stock === "in"
            ? counts.in_stock
            : counts.out_of_stock + counts.low + counts.in_stock;
    if (!checkPageInRange(res, page, total, INVENTORY_PAGE_SIZE)) return;
    const rows =
      total > 0
        ? await adminInventory(db, {
            pattern,
            category_slug: category,
            include_hidden: hidden,
            stock,
            low_threshold: LOW_STOCK_THRESHOLD,
            sort: sort.field,
            dir: sort.dir,
            page_limit: INVENTORY_PAGE_SIZE,
            page_offset: offset(page, INVENTORY_PAGE_SIZE),
          })
        : [];
    ok(
      res,
      200,
      "Inventory fetched",
      { rows, counts },
      paginationMeta(total, page, INVENTORY_PAGE_SIZE),
    );
  });

  /**
   * ListOrders is every order, newest first unless sorted otherwise, filtered
   * as orderFilters reads.
   */
  admin.get("/orders", async (req, res) => {
    const page = parsePage(req, res);
    if (page === null) return;
    const f = orderFilters(req, res);
    if (f === null) return;
    const { sort, ...where } = f;

    const total = must(await countAdminOrders(db, where)).count;
    if (!checkPageInRange(res, page, total, ORDERS_PAGE_SIZE)) return;
    const orders =
      total > 0
        ? await adminListOrders(db, {
            ...where,
            sort: sort.field,
            dir: sort.dir,
            page_limit: ORDERS_PAGE_SIZE,
            page_offset: offset(page, ORDERS_PAGE_SIZE),
          })
        : [];
    ok(
      res,
      200,
      "Orders fetched",
      orders,
      paginationMeta(total, page, ORDERS_PAGE_SIZE),
    );
  });

  /**
   * ExportOrders is the orders list as CSV: the same filters and order as
   * ListOrders, every matching order up to maxExportRows, amounts in major
   * units. Cells that a spreadsheet would run as a formula are defused.
   */
  admin.get("/orders/export.csv", async (req, res) => {
    const f = orderFilters(req, res);
    if (f === null) return;
    const { sort, ...where } = f;
    const rows = await adminExportOrders(db, {
      ...where,
      sort: sort.field,
      dir: sort.dir,
      max_rows: MAX_EXPORT_ROWS,
    });
    const name = `orders-${new Date().toISOString().slice(0, 10)}.csv`;
    res.status(200);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    res.setHeader("Cache-Control", "no-store");
    // end, not send: no ETag or 304 for a download (gin sent neither).
    res.end(exportCsv(rows));
  });

  /** GetOrder is one order with its items, customer and payment. */
  admin.get("/orders/:number", async (req, res) => {
    const number = pathNumber(req, res);
    if (number === null) return;
    const order = await adminGetOrder(db, number);
    if (order === null) {
      fail(res, 404, "ORDER_NOT_FOUND", "Order not found");
      return;
    }
    await respondOrder(req, res, db, order, "Order fetched");
  });

  /**
   * EditOrder sets the email and shipping address, and the lines when the
   * body includes them. The amount already paid stays. A cancelled or
   * refunded order is left as it is.
   */
  admin.put("/orders/:number", async (req, res) => {
    const number = pathNumber(req, res);
    if (number === null) return;
    const body = parseBody(OrderEditBodySchema, req, res);
    if (body === null) return;
    await changed(req, res, editOrder(db, number, body), "Order updated");
  });

  /** Answers a fulfilment change with the order as it now is. */
  async function changed(
    req: Request,
    res: Response,
    change: Promise<Order>,
    message: string,
  ) {
    let order: Order;
    try {
      order = await change;
    } catch (err) {
      if (err instanceof Refusal) {
        fail(res, err.status, err.code, err.message);
        return;
      }
      internal(req, res, "failed to update order", err);
      return;
    }
    await respondOrder(req, res, db, order, message);
  }

  /** ShipOrder marks a paid order shipped. */
  admin.post("/orders/:number/ship", async (req, res) => {
    const number = pathNumber(req, res);
    if (number === null) return;
    const body = parseBody(ShipOrderBodySchema, req, res);
    if (body === null) return;
    await changed(
      req,
      res,
      deps.checkout.ship(number, body.tracking_number ?? ""),
      "Order shipped",
    );
  });

  /**
   * SetOrderTracking adds, changes or (with "") removes the tracking number
   * of a shipped or delivered order; the customer sees it on their order.
   */
  admin.put("/orders/:number/tracking", async (req, res) => {
    const number = pathNumber(req, res);
    if (number === null) return;
    const body = parseBody(OrderTrackingBodySchema, req, res);
    if (body === null) return;
    const order = await setOrderTracking(db, {
      tracking_number: body.tracking_number || null,
      number,
    });
    if (order === null) {
      if ((await adminGetOrder(db, number)) === null) {
        fail(res, 404, "ORDER_NOT_FOUND", "Order not found");
      } else {
        fail(
          res,
          409,
          "INVALID_ORDER_TRANSITION",
          "Only a shipped or delivered order has a tracking number",
        );
      }
      return;
    }
    await respondOrder(req, res, db, order, "Tracking number updated");
  });

  /** DeliverOrder marks a shipped order delivered. */
  admin.post("/orders/:number/deliver", async (req, res) => {
    const number = pathNumber(req, res);
    if (number === null) return;
    await changed(req, res, deps.checkout.deliver(number), "Order delivered");
  });

  /** CancelOrder cancels an unpaid order and returns its stock. */
  admin.post("/orders/:number/cancel", async (req, res) => {
    const number = pathNumber(req, res);
    if (number === null) return;
    await changed(
      req,
      res,
      deps.checkout.cancelPending(number),
      "Order cancelled",
    );
  });

  /**
   * RefundOrder refunds part of a paid order (lines, shipping, a goodwill
   * amount) or everything left, by card and store credit as it was paid.
   */
  admin.post("/orders/:number/refund", async (req, res) => {
    if (!deps.checkout.enabled()) {
      fail(
        res,
        503,
        "PAYMENTS_UNAVAILABLE",
        "Payments are not set up on this server",
      );
      return;
    }
    const number = pathNumber(req, res);
    if (number === null) return;
    const body = parseBody(RefundOrderBodySchema, req, res);
    if (body === null) return;
    await changed(
      req,
      res,
      deps.checkout.refund(number, body, userId(req)),
      "Order refunded",
    );
  });

  /**
   * ListCustomers is every customer account, newest first unless sorted
   * otherwise, searched by a piece of the name or email, with their order
   * count, spend and last order.
   */
  admin.get("/customers", async (req, res) => {
    const page = parsePage(req, res);
    if (page === null) return;
    const q = searchQuery(req, res);
    if (q === null) return;
    const pattern = q !== "" ? containsPattern(q) : null;
    const sort = parseSort(req, res, CUSTOMER_SORTS, "joined");
    if (sort === null) return;

    const total = must(await countAdminCustomers(db, pattern)).count;
    if (!checkPageInRange(res, page, total, CUSTOMERS_PAGE_SIZE)) return;
    const customers =
      total > 0
        ? await adminListCustomers(db, {
            pattern,
            sort: sort.field,
            dir: sort.dir,
            page_limit: CUSTOMERS_PAGE_SIZE,
            page_offset: offset(page, CUSTOMERS_PAGE_SIZE),
          })
        : [];
    ok(
      res,
      200,
      "Customers fetched",
      customers,
      paginationMeta(total, page, CUSTOMERS_PAGE_SIZE),
    );
  });

  /**
   * GetCustomer is one registered account with their totals, saved addresses
   * and latest reviews. Guests are not included (404). Their orders come
   * from the orders list (?customer=).
   */
  admin.get("/customers/:userID", async (req, res) => {
    const id = pathUuid(req, res, "userID", "INVALID_USER_ID", "user ID");
    if (id === null) return;
    const [customer, addresses, reviews] = await Promise.all([
      adminGetCustomer(db, id),
      listAddresses(db, id),
      adminCustomerReviews(db, id),
    ]);
    if (customer === null) {
      fail(res, 404, "CUSTOMER_NOT_FOUND", "Customer not found");
      return;
    }
    ok(res, 200, "Customer fetched", {
      ...customer,
      average_order_value:
        customer.paid_orders > 0
          ? Math.trunc(customer.spend / customer.paid_orders)
          : 0,
      addresses,
      reviews,
    });
  });

  /**
   * SetStoreTheme switches the storefront's theme, with the headline font
   * and corners it uses in place of the theme's. One save for the whole
   * look: what's left out goes back to the theme's own.
   */
  admin.put("/settings", async (req, res) => {
    const body = parseBody(ThemeBody, req, res);
    if (body === null) return;
    ok(
      res,
      200,
      "Store theme updated",
      storeSettings(
        must(
          await updateStoreAppearance(db, {
            theme: body.theme,
            heading_font: body.heading_font ?? null,
            corners: body.corners ?? null,
          }),
        ),
      ),
    );
  });

  /**
   * SetAnnouncements turns the storefront's scrolling top banner on or off
   * and replaces its messages, in order. Off, or no messages, hides it.
   */
  admin.put("/settings/announcements", async (req, res) => {
    const body = parseBody(AnnouncementsBodySchema, req, res);
    if (body === null) return;
    ok(
      res,
      200,
      "Announcements updated",
      storeSettings(
        must(
          await updateAnnouncements(db, {
            announcements: body.announcements,
            announcements_enabled: body.announcements_enabled,
          }),
        ),
      ),
    );
  });

  /**
   * SetStoreLogo replaces the logo in the storefront's header with an
   * uploaded image, or (null) goes back to the built-in mark.
   */
  admin.put("/settings/logo", async (req, res) => {
    const body = parseBody(StoreLogoBodySchema, req, res);
    if (body === null) return;
    ok(
      res,
      200,
      "Logo updated",
      storeSettings(must(await updateStoreLogo(db, body.logo_url ?? null))),
    );
  });

  /**
   * SetStoreSizeGuide replaces the default size chart shoppers see when a
   * garment has none of its own, or (null) goes back to the built-in chart.
   */
  admin.put("/settings/size-guide", async (req, res) => {
    const body = parseBody(StoreSizeGuideBodySchema, req, res);
    if (body === null) return;
    ok(
      res,
      200,
      "Size guide updated",
      storeSettings(
        must(await updateStoreSizeGuide(db, body.size_guide_url ?? null)),
      ),
    );
  });

  /**
   * SetBusinessDetails replaces the seller's details the storefront shows
   * in its footer, contact page and legal pages.
   */
  admin.put("/settings/business", async (req, res) => {
    const body = parseBody(BusinessDetailsBodySchema, req, res);
    if (body === null) return;
    ok(
      res,
      200,
      "Business details updated",
      storeSettings(must(await updateBusinessDetails(db, body))),
    );
  });

  /**
   * SetShipping replaces what delivery costs: a flat price, free from a
   * subtotal (after any discount code), or never free without one. Bags
   * and checkouts price with it from now on; placed orders keep theirs.
   */
  admin.put("/settings/shipping", async (req, res) => {
    const body = parseBody(ShippingBodySchema, req, res);
    if (body === null) return;
    ok(
      res,
      200,
      "Delivery price updated",
      storeSettings(
        must(
          await updateShippingRule(db, {
            shipping_flat: body.flat,
            free_shipping_from: body.free_from ?? null,
            free_shipping_items: body.free_items ?? null,
          }),
        ),
      ),
    );
  });

  /**
   * SetReturnDays replaces how many days after delivery a plain tee can
   * be returned. Product copy and the banner that contain {days} show
   * this number.
   */
  admin.put("/settings/return-days", async (req, res) => {
    const body = parseBody(ReturnDaysBodySchema, req, res);
    if (body === null) return;
    ok(
      res,
      200,
      "Return window updated",
      storeSettings(must(await updateReturnDays(db, body.return_days))),
    );
  });

  /**
   * SetProductCopy replaces the shipping and returns text on product
   * pages. The first shipping sentence and perk still follow the
   * delivery price.
   */
  admin.put("/settings/product-copy", async (req, res) => {
    const body = parseBody(ProductCopyBodySchema, req, res);
    if (body === null) return;
    ok(
      res,
      200,
      "Product page copy updated",
      storeSettings(
        must(
          await updateProductCopy(db, {
            product_shipping_note: body.shipping_note,
            product_returns_perk: body.returns_perk,
            product_checkout_perk: body.checkout_perk,
          }),
        ),
      ),
    );
  });

  /**
   * SetReferrals replaces the referral programme: whether it runs, what a
   * referred friend gets off, the credit the referrer earns and when, and
   * the limits on credit. Referrals already made keep the rule they were
   * made under.
   */
  admin.put("/settings/referrals", async (req, res) => {
    const body = parseBody(ReferralBodySchema, req, res);
    if (body === null) return;
    ok(
      res,
      200,
      "Referral programme updated",
      storeSettings(
        must(
          await updateReferralRule(db, {
            referrals_enabled: body.enabled,
            referral_friend_kind: body.friend_kind,
            referral_friend_value: body.friend_value,
            referral_friend_min: body.friend_min ?? null,
            referral_reward: body.reward,
            referral_pay_after_days: body.pay_after_days,
            referral_custom_prints: body.custom_prints,
            referral_monthly_cap: body.monthly_cap ?? null,
            credit_max_percent: body.credit_max_percent,
            credit_expiry_months: body.credit_expiry_months ?? null,
          }),
        ),
      ),
    );
  });

  /**
   * ListAdmins is every registered account, newest first unless sorted
   * otherwise, searched by a piece of the name or email, 10 per page.
   * meta.admin_count is how many admins there are, search aside.
   */
  admin.get("/admins", async (req, res) => {
    const page = parsePage(req, res);
    if (page === null) return;
    const q = searchQuery(req, res);
    if (q === null) return;
    const pattern = q !== "" ? containsPattern(q) : null;
    const sort = parseSort(req, res, USER_SORTS, "joined");
    if (sort === null) return;

    const [counted, admins] = await Promise.all([
      countRegisteredUsers(db, pattern),
      countAdmins(db),
    ]);
    const total = must(counted).count;
    if (!checkPageInRange(res, page, total, ADMINS_PAGE_SIZE)) return;
    const users =
      total > 0
        ? await listAdmins(db, {
            pattern,
            sort: sort.field,
            dir: sort.dir,
            page_limit: ADMINS_PAGE_SIZE,
            page_offset: offset(page, ADMINS_PAGE_SIZE),
          })
        : [];
    ok(res, 200, "Users fetched", users.map(adminUser), {
      ...paginationMeta(total, page, ADMINS_PAGE_SIZE),
      admin_count: must(admins).count,
    });
  });

  /**
   * AddAdmin makes an existing account an admin, by its email. The person
   * signs up as a shopper first; their next sign-in (or token refresh,
   * within 15 minutes) opens the admin.
   */
  admin.post("/admins", async (req, res) => {
    const body = parseBody(AddAdminBodySchema, req, res);
    if (body === null) return;
    const user = await getUserByEmail(db, normalizeEmail(body.email));
    if (user === null || user.role === "guest") {
      fail(
        res,
        404,
        "USER_NOT_FOUND",
        "No account with that email. Ask them to sign up first.",
      );
      return;
    }
    if (user.role === "admin") {
      fail(res, 409, "ALREADY_ADMIN", "That account is already an admin");
      return;
    }
    const updated = must(await setUserRole(db, { id: user.id, role: "admin" }));
    ok(res, 201, "Admin added", adminUser(updated));
  });

  /**
   * RemoveAdmin makes an admin a customer again and signs them out
   * everywhere. Not yourself, and never the last admin.
   */
  admin.delete("/admins/:userID", async (req, res) => {
    const id = pathUuid(req, res, "userID", "INVALID_USER_ID", "user ID");
    if (id === null) return;
    if (id === userId(req)) {
      fail(
        res,
        400,
        "CANNOT_REMOVE_SELF",
        "You can't remove yourself as admin",
      );
      return;
    }
    const user = await getUserByID(db, id);
    if (user === null || user.role !== "admin") {
      fail(res, 404, "ADMIN_NOT_FOUND", "Admin not found");
      return;
    }
    if (must(await countAdmins(db)).count <= 1) {
      fail(res, 409, "LAST_ADMIN", "The store needs at least one admin");
      return;
    }
    const updated = must(await setUserRole(db, { id, role: "customer" }));
    await revokeAllUserSessions(db, id);
    ok(res, 200, "Admin removed", adminUser(updated));
  });
}

/** A registered account as the admins list shows them. */
function adminUser(
  u: Pick<User, "id" | "name" | "email" | "role" | "created_at">,
) {
  return {
    id: u.id,
    name: u.name,
    email: u.email ?? "",
    role: u.role,
    created_at: u.created_at,
  };
}

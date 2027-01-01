import { z } from "zod";
import { Uuid } from "@repo/types";
import { schemas } from "../schemas.ts";
import { body, operation } from "./shared.ts";

export function registerAdminPaths() {
  operation({
    method: "get",
    path: "/api/v1/admin/stats",
    operationId: "adminGetStats",
    tag: "Admin",
    summary: "Dashboard figures",
    description:
      "For a range of days ending today (UTC), or all time: sales (paid, shipped and delivered orders, by payment date), purchases, COGS and profit against the period before, sales by day and best sellers. Also orders by status, what needs attention, low stock, and the latest orders and reviews.",
    auth: "admin",
    request: {
      query: z.object({
        range: schemas.StatsRangeSchema.optional().describe("30d by default"),
      }),
    },
    success: {
      status: 200,
      description: "Stats fetched",
      schema: schemas.AdminStatsResponseSchema,
    },
    errors: { 400: "Unknown range (INVALID_QUERY_PARAMETER)" },
  });

  operation({
    method: "post",
    path: "/api/v1/admin/uploads",
    operationId: "adminCreateUpload",
    tag: "Admin",
    summary: "Prepare an image upload",
    description:
      "A presigned PUT for one direct browser upload to Cloudflare R2 (folder ohhobastra/products), valid for an hour. PUT the file to upload_url with the given Content-Type, then save the returned url and public_id.",
    auth: "admin",
    request: body(schemas.UploadBodySchema),
    success: {
      status: 200,
      description: "Upload ready",
      schema: schemas.UploadTicketResponseSchema,
    },
    errors: { 400: "Invalid body (VALIDATION_FAILED)" },
  });

  const page = z.int().min(1).max(100_000).optional();
  const orderFilters = {
    status: schemas.OrderStatusSchema.optional(),
    q: z.string().max(100).optional(),
    customer: Uuid.optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    sort: schemas.OrderSortSchema.optional(),
    dir: schemas.SortDirSchema.optional(),
  };
  const number = z.object({ number: z.int().positive() });
  const orderErrors = {
    400: "Invalid order number (INVALID_ORDER_NUMBER)",
    404: "No order with that number (ORDER_NOT_FOUND)",
  };

  operation({
    method: "get",
    path: "/api/v1/admin/orders",
    operationId: "adminListOrders",
    tag: "Admin",
    summary: "All orders",
    description:
      "Newest first unless sorted, 20 per page. q is an order number (1042, OHB-1042 or #1042) or a piece of the customer's email; customer is a user ID; from and to are placed dates (UTC, both included).",
    auth: "admin",
    request: { query: z.object({ page, ...orderFilters }) },
    success: {
      status: 200,
      description: "Orders fetched",
      schema: schemas.AdminOrderListResponseSchema,
    },
    errors: {
      400: "Invalid page or filter (INVALID_PAGE_PARAMETER, INVALID_QUERY_PARAMETER)",
    },
  });

  operation({
    method: "get",
    path: "/api/v1/admin/counts",
    operationId: "adminGetCounts",
    tag: "Admin",
    summary: "What's waiting",
    description:
      "Orders by status, paid orders short of stock, failed emails and sold-out variants: the nav badges and order tabs.",
    auth: "admin",
    success: {
      status: 200,
      description: "Counts fetched",
      schema: schemas.AdminCountsResponseSchema,
    },
  });

  operation({
    method: "get",
    path: "/api/v1/admin/inventory",
    operationId: "adminListInventory",
    tag: "Admin",
    summary: "Stock by variant",
    description:
      "One row per variant on sale (hidden=true adds hidden variants and products), lowest stock first unless sorted otherwise, 25 per page, with the count at each stock level. q is a piece of the product name or SKU; category includes its subcategories.",
    auth: "admin",
    request: {
      query: z.object({
        page,
        q: z.string().max(100).optional(),
        category: z.string().optional().describe("A category slug"),
        stock: schemas.StockLevelSchema.optional(),
        hidden: z.boolean().optional(),
        sort: schemas.InventorySortSchema.optional(),
        dir: schemas.SortDirSchema.optional(),
      }),
    },
    success: {
      status: 200,
      description: "Inventory fetched",
      schema: schemas.AdminInventoryResponseSchema,
    },
    errors: {
      400: "Invalid page or filter (INVALID_PAGE_PARAMETER, INVALID_QUERY_PARAMETER)",
    },
  });

  operation({
    method: "get",
    path: "/api/v1/admin/emails",
    operationId: "adminListEmails",
    tag: "Admin",
    summary: "The email outbox",
    description:
      "Order emails, newest first, 25 per page, with the count of each status.",
    auth: "admin",
    request: {
      query: z.object({ page, status: schemas.EmailStatusSchema.optional() }),
    },
    success: {
      status: 200,
      description: "Emails fetched",
      schema: schemas.AdminEmailListResponseSchema,
    },
    errors: {
      400: "Invalid page or status (INVALID_PAGE_PARAMETER, INVALID_QUERY_PARAMETER)",
    },
  });

  operation({
    method: "post",
    path: "/api/v1/admin/emails/{emailID}/retry",
    operationId: "adminRetryEmail",
    tag: "Admin",
    summary: "Send a failed email again",
    description:
      "Puts it back in the queue with a fresh set of attempts; the sender takes it within seconds.",
    auth: "admin",
    request: { params: z.object({ emailID: Uuid }) },
    success: {
      status: 200,
      description: "Email queued again",
      schema: schemas.AdminEmailResponseSchema,
    },
    errors: {
      400: "Invalid id (INVALID_EMAIL_ID)",
      404: "No such email (EMAIL_NOT_FOUND)",
      409: "It hasn't failed (EMAIL_NOT_FAILED)",
    },
  });

  operation({
    method: "get",
    path: "/api/v1/admin/search",
    operationId: "adminSearch",
    tag: "Admin",
    summary: "Search orders, products and customers",
    description:
      "For the command palette: orders by number or a piece of the email, products by name or SKU (hidden ones too), customers by name or email; up to 5 of each.",
    auth: "admin",
    request: { query: z.object({ q: z.string().min(1).max(100) }) },
    success: {
      status: 200,
      description: "Search done",
      schema: schemas.AdminSearchResponseSchema,
    },
    errors: { 400: "q missing or too long (INVALID_QUERY_PARAMETER)" },
  });

  operation({
    method: "get",
    path: "/api/v1/admin/customers",
    operationId: "adminListCustomers",
    tag: "Admin",
    summary: "Customer accounts",
    description:
      "Newest first, 20 per page, with each one's placed orders, spend (paid, shipped and delivered) and last order. q is a piece of the name or email.",
    auth: "admin",
    request: {
      query: z.object({
        page,
        q: z.string().max(100).optional(),
        sort: schemas.CustomerSortSchema.optional(),
        dir: schemas.SortDirSchema.optional(),
      }),
    },
    success: {
      status: 200,
      description: "Customers fetched",
      schema: schemas.AdminCustomerListResponseSchema,
    },
    errors: {
      400: "Invalid page or search (INVALID_PAGE_PARAMETER, INVALID_QUERY_PARAMETER)",
    },
  });

  operation({
    method: "get",
    path: "/api/v1/admin/customers/{userID}",
    operationId: "adminGetCustomer",
    tag: "Admin",
    summary: "A customer",
    description:
      "Their totals, saved addresses and latest reviews. Admin accounts aren't customers.",
    auth: "admin",
    request: { params: z.object({ userID: Uuid }) },
    success: {
      status: 200,
      description: "Customer fetched",
      schema: schemas.AdminCustomerResponseSchema,
    },
    errors: {
      400: "Invalid id (INVALID_USER_ID)",
      404: "No customer with that id (CUSTOMER_NOT_FOUND)",
    },
  });

  operation({
    method: "get",
    path: "/api/v1/admin/orders/export.csv",
    operationId: "adminExportOrders",
    tag: "Admin",
    summary: "Orders as CSV",
    description:
      "The orders list's filters and order, every match up to 10,000 rows, amounts in major units. Text a spreadsheet would run as a formula starts with an apostrophe.",
    auth: "admin",
    request: { query: z.object(orderFilters) },
    success: {
      status: 200,
      description: "A CSV file (attachment)",
      schema: z.string(),
      contentType: "text/csv",
    },
    errors: { 400: "Invalid filter (INVALID_QUERY_PARAMETER)" },
  });

  operation({
    method: "get",
    path: "/api/v1/admin/orders/{number}",
    operationId: "adminGetOrder",
    tag: "Admin",
    summary: "One order",
    description: "With its items, customer and payment.",
    auth: "admin",
    request: { params: number },
    success: {
      status: 200,
      description: "Order fetched",
      schema: schemas.AdminOrderDetailResponseSchema,
    },
    errors: orderErrors,
  });

  const transition =
    "Not allowed in the order's status (INVALID_ORDER_TRANSITION)";

  operation({
    method: "post",
    path: "/api/v1/admin/orders/{number}/ship",
    operationId: "adminShipOrder",
    tag: "Admin",
    summary: "Mark an order shipped",
    description:
      "A paid order becomes shipped, with its tracking number if given.",
    auth: "admin",
    request: { params: number, ...body(schemas.ShipOrderBodySchema) },
    success: {
      status: 200,
      description: "Order shipped",
      schema: schemas.AdminOrderDetailResponseSchema,
    },
    errors: {
      400: "Invalid order number or body (INVALID_ORDER_NUMBER, VALIDATION_FAILED)",
      404: orderErrors[404],
      409: transition,
    },
  });

  operation({
    method: "put",
    path: "/api/v1/admin/orders/{number}",
    operationId: "adminEditOrder",
    tag: "Admin",
    summary: "Edit an order",
    description:
      "Sets the email and shipping address. items, when given, replaces the lines of a paid order that hasn't shipped and has no refund: stock follows, the order total is recalculated, and shipping, any discount and the amount already paid stay. A cancelled or refunded order cannot be edited. Later emails go to the new address.",
    auth: "admin",
    request: { params: number, ...body(schemas.OrderEditBodySchema) },
    success: {
      status: 200,
      description: "Order updated",
      schema: schemas.AdminOrderDetailResponseSchema,
    },
    errors: {
      400: "Invalid order number or body (INVALID_ORDER_NUMBER, VALIDATION_FAILED)",
      404: orderErrors[404],
      409: "The order cannot be edited that way (INVALID_ORDER_TRANSITION)",
    },
  });

  operation({
    method: "put",
    path: "/api/v1/admin/orders/{number}/tracking",
    operationId: "adminSetOrderTracking",
    tag: "Admin",
    summary: "Set an order's tracking number",
    description:
      "Adds, changes or (with an empty string) removes the tracking number of a shipped or delivered order. The customer sees it on their order page.",
    auth: "admin",
    request: { params: number, ...body(schemas.OrderTrackingBodySchema) },
    success: {
      status: 200,
      description: "Tracking number updated",
      schema: schemas.AdminOrderDetailResponseSchema,
    },
    errors: {
      400: "Invalid order number or body (INVALID_ORDER_NUMBER, VALIDATION_FAILED)",
      404: orderErrors[404],
      409: "The order isn't shipped or delivered (INVALID_ORDER_TRANSITION)",
    },
  });

  operation({
    method: "post",
    path: "/api/v1/admin/orders/{number}/deliver",
    operationId: "adminDeliverOrder",
    tag: "Admin",
    summary: "Mark an order delivered",
    description: "A shipped order becomes delivered.",
    auth: "admin",
    request: { params: number },
    success: {
      status: 200,
      description: "Order delivered",
      schema: schemas.AdminOrderDetailResponseSchema,
    },
    errors: { ...orderErrors, 409: transition },
  });

  operation({
    method: "post",
    path: "/api/v1/admin/orders/{number}/cancel",
    operationId: "adminCancelOrder",
    tag: "Admin",
    summary: "Cancel an unpaid order",
    description:
      "A pending order is cancelled and its stock returned. Its Stripe page is expired first; if it was paid meanwhile, the order is settled as paid and the answer is 409 ORDER_ALREADY_PAID.",
    auth: "admin",
    request: { params: number },
    success: {
      status: 200,
      description: "Order cancelled",
      schema: schemas.AdminOrderDetailResponseSchema,
    },
    errors: {
      ...orderErrors,
      409: "Not pending, still opening its checkout or settling a payment, or just paid (INVALID_ORDER_TRANSITION, ORDER_ALREADY_PAID)",
      502: "Stripe didn't answer; nothing changed (PAYMENT_PROVIDER_ERROR)",
    },
  });

  operation({
    method: "post",
    path: "/api/v1/admin/orders/{number}/refund",
    operationId: "adminRefundOrder",
    tag: "Admin",
    summary: "Refund an order, in part or in full",
    description:
      "Refunds chosen lines (quantities up to what is left of each), the shipping (once) and/or a goodwill amount of a paid, shipped, delivered or partly refunded order; without any of them, everything left. Lines are worth what was paid for them (the order's discount shared out over the lines, rounded to the cent so the parts add up). The money goes back by card (a Stripe refund) and store credit in the shares the order was paid. Each refund is keyed by request_id, so a retry refunds once. The order becomes partially_refunded, then refunded once nothing is left.",
    auth: "admin",
    request: { params: number, ...body(schemas.RefundOrderBodySchema) },
    success: {
      status: 200,
      description: "Order refunded",
      schema: schemas.AdminOrderDetailResponseSchema,
    },
    errors: {
      400: "Invalid order number or body (INVALID_ORDER_NUMBER, VALIDATION_FAILED)",
      404: orderErrors[404],
      409: "Not refundable in its status, no payment recorded, Stripe declined it, the request id is another order's, lines or shipping that can't be refunded, or more than is left (INVALID_ORDER_TRANSITION, REFUND_REFUSED, REFUND_REQUEST_REUSED, INVALID_REFUND, REFUND_TOO_LARGE)",
      502: "Stripe didn't answer; nothing changed (PAYMENT_PROVIDER_ERROR)",
      503: "Payments aren't set up (PAYMENTS_UNAVAILABLE)",
    },
  });

  operation({
    method: "get",
    path: "/api/v1/admin/reviews",
    operationId: "adminListReviews",
    tag: "Admin",
    summary: "All reviews",
    description: "Newest first, 20 per page, for moderation.",
    auth: "admin",
    request: {
      query: z.object({
        page,
        status: schemas.ReviewStatusSchema.optional(),
        rating: z.int().min(1).max(5).optional(),
      }),
    },
    success: {
      status: 200,
      description: "Reviews fetched",
      schema: schemas.AdminReviewListResponseSchema,
    },
    errors: {
      400: "Invalid page or filter (INVALID_PAGE_PARAMETER, INVALID_QUERY_PARAMETER)",
    },
  });

  operation({
    method: "put",
    path: "/api/v1/admin/reviews/{id}/status",
    operationId: "adminSetReviewStatus",
    tag: "Admin",
    summary: "Publish or hide a review",
    description: "The product's rating counts published reviews only.",
    auth: "admin",
    request: {
      params: z.object({ id: z.uuid() }),
      ...body(schemas.ReviewStatusBodySchema),
    },
    success: {
      status: 200,
      description: "Review updated",
      schema: schemas.AdminReviewResponseSchema,
    },
    errors: {
      400: "Invalid id or body (INVALID_REVIEW_ID, VALIDATION_FAILED)",
      404: "No such review (REVIEW_NOT_FOUND)",
    },
  });

  operation({
    method: "put",
    path: "/api/v1/admin/settings",
    operationId: "adminSetStoreTheme",
    tag: "Admin",
    summary: "Change the store's theme",
    description:
      "Sets the theme, and the headline font and corner style used in place of the theme's (left out or null: the theme's own). The storefront switches on its next render.",
    auth: "admin",
    request: body(schemas.StoreThemeBodySchema),
    success: {
      status: 200,
      description: "Store theme updated",
      schema: schemas.StoreSettingsResponseSchema,
    },
    errors: { 400: "Unknown theme, font or corner style (VALIDATION_FAILED)" },
  });

  operation({
    method: "put",
    path: "/api/v1/admin/settings/announcements",
    operationId: "adminSetAnnouncements",
    tag: "Admin",
    summary: "Change the top banner",
    description:
      "Turns the storefront's scrolling banner on or off and replaces its messages, in order. Off (or no messages) hides it; the messages are kept.",
    auth: "admin",
    request: body(schemas.AnnouncementsBodySchema),
    success: {
      status: 200,
      description: "Announcements updated",
      schema: schemas.StoreSettingsResponseSchema,
    },
    errors: {
      400: "Too many messages, or an empty or too long one (VALIDATION_FAILED)",
    },
  });

  operation({
    method: "put",
    path: "/api/v1/admin/settings/business",
    operationId: "adminSetBusinessDetails",
    tag: "Admin",
    summary: "Change the business details",
    description:
      "Replaces the seller's name, business ID, address, email and phone, which the storefront shows in its footer, contact page and legal pages. Empty strings clear a field.",
    auth: "admin",
    request: body(schemas.BusinessDetailsBodySchema),
    success: {
      status: 200,
      description: "Business details updated",
      schema: schemas.StoreSettingsResponseSchema,
    },
    errors: {
      400: "A field too long, or an invalid email (VALIDATION_FAILED)",
    },
  });

  operation({
    method: "put",
    path: "/api/v1/admin/settings/logo",
    operationId: "adminSetStoreLogo",
    tag: "Admin",
    summary: "Change the store's logo",
    description:
      "Replaces the logo in the storefront's header with an uploaded image's URL, or null for the built-in mark.",
    auth: "admin",
    request: body(schemas.StoreLogoBodySchema),
    success: {
      status: 200,
      description: "Logo updated",
      schema: schemas.StoreSettingsResponseSchema,
    },
    errors: {
      400: "Not an https URL (VALIDATION_FAILED)",
    },
  });

  operation({
    method: "put",
    path: "/api/v1/admin/settings/size-guide",
    operationId: "adminSetStoreSizeGuide",
    tag: "Admin",
    summary: "Change the store's default size chart",
    description:
      "Replaces the size chart shoppers see when a garment has none of its own, or null for the built-in oversized T-shirt chart.",
    auth: "admin",
    request: body(schemas.StoreSizeGuideBodySchema),
    success: {
      status: 200,
      description: "Size guide updated",
      schema: schemas.StoreSettingsResponseSchema,
    },
    errors: {
      400: "Not an https URL (VALIDATION_FAILED)",
    },
  });

  operation({
    method: "put",
    path: "/api/v1/admin/settings/shipping",
    operationId: "adminSetShipping",
    tag: "Admin",
    summary: "Change the delivery price",
    description:
      "Replaces what delivery costs: a flat price, free from a subtotal counted after any discount code (left out or null: never free). Bags and checkouts are priced with it at once; placed orders keep what they were charged.",
    auth: "admin",
    request: body(schemas.ShippingBodySchema),
    success: {
      status: 200,
      description: "Delivery price updated",
      schema: schemas.StoreSettingsResponseSchema,
    },
    errors: {
      400: "A price or threshold out of range, or not whole cents (VALIDATION_FAILED)",
    },
  });

  operation({
    method: "put",
    path: "/api/v1/admin/settings/return-days",
    operationId: "adminSetReturnDays",
    tag: "Admin",
    summary: "Change the return window",
    description:
      "Replaces how many days after delivery a plain tee can be returned. Product copy and the banner that contain {days} show this number.",
    auth: "admin",
    request: body(schemas.ReturnDaysBodySchema),
    success: {
      status: 200,
      description: "Return window updated",
      schema: schemas.StoreSettingsResponseSchema,
    },
    errors: {
      400: "A day count out of range, or not a whole number (VALIDATION_FAILED)",
    },
  });

  operation({
    method: "put",
    path: "/api/v1/admin/settings/product-copy",
    operationId: "adminSetProductCopy",
    tag: "Admin",
    summary: "Change the product-page shipping and returns copy",
    description:
      "Replaces the Shipping & returns note and the returns and checkout lines on product pages. The first shipping sentence and perk still come from the delivery price.",
    auth: "admin",
    request: body(schemas.ProductCopyBodySchema),
    success: {
      status: 200,
      description: "Product page copy updated",
      schema: schemas.StoreSettingsResponseSchema,
    },
    errors: {
      400: "An empty line, or one over the length limit (VALIDATION_FAILED)",
    },
  });

  operation({
    method: "put",
    path: "/api/v1/admin/settings/referrals",
    operationId: "adminSetReferrals",
    tag: "Admin",
    summary: "Change the referral programme",
    description:
      "Replaces the referral programme: whether it runs, a referred friend's discount (cents or a percent, from an optional minimum), the referrer's credit and how many days after the friend's order it's paid, a monthly cap, and how much of an order credit can pay and when it lapses. Referrals already made keep the rule they were made under.",
    auth: "admin",
    request: body(schemas.ReferralBodySchema),
    success: {
      status: 200,
      description: "Referral programme updated",
      schema: schemas.StoreSettingsResponseSchema,
    },
    errors: {
      400: "An amount, percent or limit out of range, or not whole cents (VALIDATION_FAILED)",
    },
  });

  operation({
    method: "get",
    path: "/api/v1/admin/admins",
    operationId: "adminListAdmins",
    tag: "Admin",
    summary: "Registered accounts",
    description:
      "Every shopper and admin, newest first unless sorted otherwise, 10 per page. q is a piece of the name or email. Guests are not included. meta.admin_count is how many admins there are, search aside.",
    auth: "admin",
    request: {
      query: z.object({
        page,
        q: z.string().max(100).optional(),
        sort: schemas.AdminUserSortSchema.optional(),
        dir: schemas.SortDirSchema.optional(),
      }),
    },
    success: {
      status: 200,
      description: "Users fetched",
      schema: schemas.AdminUserListResponseSchema,
    },
    errors: {
      400: "Invalid page or search (INVALID_PAGE_PARAMETER, INVALID_QUERY_PARAMETER)",
    },
  });

  operation({
    method: "post",
    path: "/api/v1/admin/admins",
    operationId: "adminAddAdmin",
    tag: "Admin",
    summary: "Make an account an admin",
    description:
      "By the email of an existing account (they sign up first). It takes effect at their next sign-in or token refresh.",
    auth: "admin",
    request: body(schemas.AddAdminBodySchema),
    success: {
      status: 201,
      description: "Admin added",
      schema: schemas.AdminUserResponseSchema,
    },
    errors: {
      400: "Invalid email (VALIDATION_FAILED)",
      404: "No account with that email (USER_NOT_FOUND)",
      409: "Already an admin (ALREADY_ADMIN)",
    },
  });

  operation({
    method: "delete",
    path: "/api/v1/admin/admins/{userID}",
    operationId: "adminRemoveAdmin",
    tag: "Admin",
    summary: "Remove an admin",
    description:
      "Makes them a customer again and signs them out everywhere. Not yourself, and never the last admin.",
    auth: "admin",
    request: { params: z.object({ userID: Uuid }) },
    success: {
      status: 200,
      description: "Admin removed",
      schema: schemas.AdminUserResponseSchema,
    },
    errors: {
      400: "Invalid id, or yourself (INVALID_USER_ID, CANNOT_REMOVE_SELF)",
      404: "No admin with that id (ADMIN_NOT_FOUND)",
      409: "The last admin (LAST_ADMIN)",
    },
  });
}

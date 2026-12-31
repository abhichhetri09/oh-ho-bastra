import { z } from "zod";
import {
  Cents,
  MessageResponseSchema,
  PaginationMetaSchema,
  paginatedResponse,
  successResponse,
  Timestamp,
  Uuid,
} from "../api/response";
import { MAX_LINE_QUANTITY } from "../cart/cart";
import {
  AddressInputSchema,
  AddressSchema,
  CheckoutEmailSchema,
  OrderItemSchema,
  OrderSchema,
  OrderStatusSchema,
} from "../order/order";
import { VariantOptionSchema } from "../product/product";

export const ReviewStatusSchema = z
  .enum(["published", "hidden"])
  .meta({ id: "ReviewStatus" });
export type ReviewStatus = z.infer<typeof ReviewStatusSchema>;

export const StatsRangeSchema = z.enum(["7d", "30d", "90d", "all"]).meta({
  id: "StatsRange",
  description: "Days ending today (UTC), or all time",
});
export type StatsRange = z.infer<typeof StatsRangeSchema>;

const PeriodTotalsSchema = z
  .object({
    revenue: Cents.describe("Paid, shipped and delivered orders"),
    orders: z.int().nonnegative(),
    average_order_value: Cents,
    new_customers: z.int().nonnegative(),
    purchases: Cents.describe("Blank stock bought in the period"),
    cogs: Cents.describe("Blank cost of items sold in the period"),
    gross_profit: z.int().describe("Revenue minus COGS"),
    gross_margin: z.int().describe("(Gross profit ÷ revenue) × 100"),
  })
  .meta({
    id: "PeriodTotals",
    description: "Sales by payment date, sign-ups, purchases and profit",
  });

export const AdminStatsSchema = z
  .object({
    range: StatsRangeSchema,
    current: PeriodTotalsSchema.describe("The range"),
    previous: PeriodTotalsSchema.describe("The same number of days before it"),
    customers: z.int().nonnegative().describe("Customer accounts, all time"),
    stock_value: Cents.describe(
      "Current shelf value of blanks that have a purchase cost",
    ),
    series: z
      .array(
        z.object({
          day: z.iso.date(),
          revenue: Cents,
          orders: z.int().nonnegative(),
        }),
      )
      .describe("Every day of the range (UTC), oldest first"),
    orders_by_status: z
      .object({
        pending: z.int().nonnegative(),
        paid: z.int().nonnegative(),
        shipped: z.int().nonnegative(),
        delivered: z.int().nonnegative(),
        cancelled: z.int().nonnegative(),
        partially_refunded: z.int().nonnegative(),
        refunded: z.int().nonnegative(),
      })
      .describe("Every order by status, all time"),
    top_products: z
      .array(
        z.object({
          product_id: Uuid,
          product_name: z.string(),
          image: z.string().describe("Empty when the product has none"),
          units: z.int().positive(),
          revenue: Cents,
          cogs: Cents,
          profit: z.int().describe("Line revenue minus blank cost"),
        }),
      )
      .describe("Best sellers by revenue in the range (5 at most)"),
    needs_attention: z.object({
      to_ship: z.int().nonnegative().describe("Paid orders"),
      oversold: z
        .int()
        .nonnegative()
        .describe("Paid orders with an item short of stock"),
      failed_emails: z.int().nonnegative().describe("Emails given up on"),
      out_of_stock: z
        .int()
        .nonnegative()
        .describe(
          "Blanks with fewer than 4 left, plus unlinked variants under 4",
        ),
    }),
    low_stock: z
      .array(
        z.object({
          product_id: Uuid,
          product_name: z.string(),
          variant_id: Uuid,
          sku: z.string().nullable(),
          stock: z.int().nonnegative(),
          garment: z.string().nullable(),
        }),
      )
      .describe(
        "Active variants with fewer than 4 left, lowest first (10 at most)",
      ),
    recent_orders: z.array(
      z.object({
        id: Uuid,
        number: z.int().positive(),
        status: OrderStatusSchema,
        total: Cents,
        currency: z.string(),
        email: z.string(),
        created_at: Timestamp,
        paid_at: Timestamp.nullable(),
        cogs: Cents,
        profit: z.int().describe("Order total minus blank cost"),
      }),
    ),
    recent_reviews: z
      .array(
        z.object({
          id: Uuid,
          rating: z.int().min(1).max(5),
          title: z.string(),
          status: ReviewStatusSchema,
          created_at: Timestamp,
          product_id: Uuid,
          product_name: z.string(),
          author_name: z.string(),
        }),
      )
      .describe("The 5 latest, hidden ones too"),
  })
  .meta({ id: "AdminStats" });
export type AdminStats = z.infer<typeof AdminStatsSchema>;

export const AdminStatsResponseSchema = successResponse(AdminStatsSchema).meta({
  id: "AdminStatsResponse",
});

export const IMAGE_CONTENT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
] as const;

/** 10 MB, the same limit the admin's file picker enforces. */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export const UploadBodySchema = z
  .object({
    content_type: z.enum(IMAGE_CONTENT_TYPES),
    content_length: z.int().min(1).max(MAX_IMAGE_BYTES),
  })
  .meta({
    id: "UploadBody",
    description: "The image the admin is about to upload.",
  });
export type UploadBody = z.infer<typeof UploadBodySchema>;

export const UploadTicketSchema = z
  .object({
    upload_url: z.url().describe("PUT the file here"),
    url: z.url().describe("The image's public URL, once the PUT succeeds"),
    public_id: z.string().describe("The object key, stored with the URL"),
    content_type: z
      .string()
      .describe("Send this as the PUT's Content-Type header"),
    expires_in: z.int().describe("Seconds the upload URL stays valid"),
  })
  .meta({
    id: "UploadTicket",
    description:
      "PUT the file to upload_url with Content-Type set to content_type. Then save url and public_id.",
  });
export type UploadTicket = z.infer<typeof UploadTicketSchema>;

export const UploadTicketResponseSchema = successResponse(
  UploadTicketSchema,
).meta({ id: "UploadTicketResponse" });

export const AdminOrderRowSchema = z
  .object({
    id: Uuid,
    number: z.int().positive(),
    status: OrderStatusSchema,
    total: Cents,
    currency: z.string(),
    email: z.string(),
    customer_name: z.string(),
    guest: z.boolean().describe("Placed without an account"),
    item_count: z.int().nonnegative(),
    created_at: Timestamp,
    paid_at: Timestamp.nullable(),
  })
  .meta({
    id: "AdminOrderRow",
    description: "A row of the admin orders table.",
  });
export type AdminOrderRow = z.infer<typeof AdminOrderRowSchema>;

export const AdminOrderListResponseSchema = paginatedResponse(
  AdminOrderRowSchema,
).meta({ id: "AdminOrderListResponse" });

export const PaymentSchema = z
  .object({
    id: Uuid,
    order_id: Uuid,
    stripe_session_id: z.string(),
    stripe_payment_intent_id: z.string().nullable(),
    amount: Cents,
    currency: z.string(),
    created_at: Timestamp,
    stripe_refund_id: z.string().nullable(),
    refunded_at: Timestamp.nullable(),
  })
  .meta({ id: "Payment", description: "The Stripe payment of an order." });
export type Payment = z.infer<typeof PaymentSchema>;

export const AdminOrderItemSchema = OrderItemSchema.extend({
  stock_shortfall: z
    .int()
    .nonnegative()
    .describe("How many weren't in stock when it was paid for"),
}).meta({ id: "AdminOrderItem" });

export const RefundStatusSchema = z
  .enum(["pending", "requires_action", "succeeded", "failed", "canceled"])
  .describe(
    "Stripe's status of the card part; pending and requires_action count as refunded until they fail",
  )
  .meta({ id: "RefundStatus" });
export type RefundStatus = z.infer<typeof RefundStatusSchema>;

export const OrderRefundLineSchema = z
  .object({
    order_item_id: Uuid,
    quantity: z.int().positive(),
    amount: Cents.describe("What these units came to, after the discount"),
    restocked: z.int().nonnegative().describe("Units returned to stock"),
  })
  .meta({ id: "OrderRefundLine" });

export const AdminOrderRefundSchema = z
  .object({
    id: Uuid,
    stripe_refund_id: z
      .string()
      .nullable()
      .describe("null when nothing went back by card"),
    status: RefundStatusSchema,
    amount_card: Cents,
    amount_credit: Cents.describe("Given back as store credit"),
    amount_items: Cents,
    amount_shipping: Cents,
    amount_extra: Cents.describe("Goodwill, or a Dashboard refund"),
    shipping: z.boolean(),
    source: z
      .enum(["admin", "stripe"])
      .describe("stripe: made in the Stripe Dashboard"),
    note: z.string(),
    created_by: z
      .object({ id: Uuid, name: z.string() })
      .nullable()
      .describe("The admin who made it"),
    failure_reason: z.string().nullable(),
    created_at: Timestamp,
    lines: z.array(OrderRefundLineSchema),
  })
  .meta({ id: "AdminOrderRefund", description: "One refund of an order." });
export type AdminOrderRefund = z.infer<typeof AdminOrderRefundSchema>;

export const AdminOrderDetailSchema = OrderSchema.extend({
  items: z.array(AdminOrderItemSchema),
  refunds: z.array(AdminOrderRefundSchema).describe("Oldest first"),
  customer: z.object({
    id: Uuid,
    name: z.string(),
    email: z
      .string()
      .describe("The account's email; a guest's is the order's own"),
    guest: z.boolean().describe("Placed without an account"),
  }),
  payment: PaymentSchema.nullable().describe("null until the order is paid"),
}).meta({ id: "AdminOrderDetail" });
export type AdminOrderDetail = z.infer<typeof AdminOrderDetailSchema>;

export const AdminOrderDetailResponseSchema = successResponse(
  AdminOrderDetailSchema,
).meta({ id: "AdminOrderDetailResponse" });

// Bodies of the admin order actions.
export const ShipOrderBodySchema = z
  .object({
    tracking_number: z.string().trim().max(64).optional(),
  })
  .meta({ id: "ShipOrderBody" });
export type ShipOrderBody = z.infer<typeof ShipOrderBodySchema>;

export const OrderTrackingBodySchema = z
  .object({
    tracking_number: z
      .string()
      .trim()
      .max(64, "Tracking number cannot exceed 64 characters")
      .describe("The carrier's tracking number; empty removes it."),
  })
  .meta({ id: "OrderTrackingBody" });
export type OrderTrackingBody = z.infer<typeof OrderTrackingBodySchema>;

export const OrderEditItemSchema = z
  .object({
    id: Uuid.optional().describe(
      "An existing line. Omit it to add the variant as a new line.",
    ),
    variant_id: Uuid.describe("The variant this line ships"),
    quantity: z
      .int()
      .min(1)
      .max(MAX_LINE_QUANTITY)
      .describe(`1 to ${MAX_LINE_QUANTITY}`),
  })
  .meta({ id: "OrderEditItem" });
export type OrderEditItem = z.infer<typeof OrderEditItemSchema>;

export const OrderEditBodySchema = z
  .object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .pipe(CheckoutEmailSchema)
      .describe("Where the order's emails go. Trimmed and lowercased."),
    shipping_address: AddressInputSchema.describe(
      "The address the parcel is sent to. Changing it does not change the shipping already charged.",
    ),
    items: z
      .array(OrderEditItemSchema)
      .min(1)
      .max(50)
      .optional()
      .describe(
        "The lines the order should have. Only a paid order that hasn't shipped and has no refund. Omit to leave the items as they are. The amount already paid stays; the order total follows the new lines. Shipping and any discount stay as charged.",
      ),
  })
  .meta({ id: "OrderEditBody" });
export type OrderEditBody = z.infer<typeof OrderEditBodySchema>;

export const RefundOrderBodySchema = z
  .object({
    request_id: Uuid.optional().describe(
      "A new id per refund the admin means to make: a retry with it refunds once. Required with items, shipping or extra.",
    ),
    restock: z
      .boolean()
      .describe(
        "Return the refunded units to stock: yes for units that never shipped, or came back",
      ),
    items: z
      .array(
        z.object({
          item_id: Uuid,
          quantity: z.int().positive(),
          restock: z
            .boolean()
            .optional()
            .describe("This line's restock, overriding the refund's"),
        }),
      )
      .max(100)
      .optional()
      .describe("Lines and how many of each, at most what is left of each"),
    shipping: z.boolean().optional().describe("Refund the shipping (once)"),
    extra: Cents.max(100_000_000)
      .optional()
      .describe("A goodwill amount on top, cents"),
    note: z
      .string()
      .trim()
      .max(500, "The note cannot exceed 500 characters")
      .optional()
      .describe("Why: kept with the refund"),
  })
  .refine(
    (b) =>
      b.request_id !== undefined ||
      (b.items === undefined &&
        b.shipping === undefined &&
        (b.extra ?? 0) === 0),
    {
      message: "request_id is required for a partial refund",
      path: ["request_id"],
    },
  )
  .meta({
    id: "RefundOrderBody",
    description:
      "Without items, shipping or extra, everything left is refunded. Each refund is split between card and store credit in the shares the order was paid.",
  });
export type RefundOrderBody = z.infer<typeof RefundOrderBodySchema>;

export const ReviewStatusBodySchema = z
  .object({ status: ReviewStatusSchema })
  .meta({ id: "ReviewStatusBody" });

export const AdminReviewSchema = z
  .object({
    id: Uuid,
    rating: z.int().min(1).max(5),
    title: z.string(),
    body: z.string(),
    status: ReviewStatusSchema,
    created_at: Timestamp,
    updated_at: Timestamp,
    product_id: Uuid,
    product_name: z.string(),
    product_slug: z.string(),
    author_name: z.string(),
    author_email: z.string(),
  })
  .meta({
    id: "AdminReview",
    description: "A review with its product and author.",
  });
export type AdminReview = z.infer<typeof AdminReviewSchema>;

export const AdminReviewListResponseSchema = paginatedResponse(
  AdminReviewSchema,
).meta({ id: "AdminReviewListResponse" });

export const AdminReviewResponseSchema = successResponse(
  AdminReviewSchema,
).meta({ id: "AdminReviewResponse" });

// Customers: "orders" are placed orders (not abandoned checkouts), "spend"
// is paid, shipped and delivered orders (refunds don't count).

export const AdminCustomerRowSchema = z
  .object({
    id: Uuid,
    name: z.string(),
    email: z.string(),
    created_at: Timestamp,
    orders: z.int().nonnegative(),
    spend: Cents,
    last_order_at: Timestamp.nullable().describe("null before the first"),
  })
  .meta({ id: "AdminCustomerRow" });
export type AdminCustomerRow = z.infer<typeof AdminCustomerRowSchema>;

export const AdminCustomerListResponseSchema = paginatedResponse(
  AdminCustomerRowSchema,
).meta({ id: "AdminCustomerListResponse" });

export const AdminCustomerSchema = z
  .object({
    id: Uuid,
    name: z.string(),
    email: z.string(),
    created_at: Timestamp,
    orders: z.int().nonnegative(),
    spend: Cents,
    paid_orders: z.int().nonnegative().describe("Paid, shipped or delivered"),
    average_order_value: Cents.describe("Spend per paid order"),
    first_order_at: Timestamp.nullable(),
    last_order_at: Timestamp.nullable(),
    addresses: z.array(AddressSchema),
    reviews: z
      .array(
        z.object({
          id: Uuid,
          rating: z.int().min(1).max(5),
          title: z.string(),
          body: z.string(),
          status: ReviewStatusSchema,
          created_at: Timestamp,
          product_id: Uuid,
          product_name: z.string(),
        }),
      )
      .describe("The 10 latest"),
  })
  .meta({
    id: "AdminCustomer",
    description: "Orders come from adminListOrders with customer=",
  });
export type AdminCustomer = z.infer<typeof AdminCustomerSchema>;

export const AdminCustomerResponseSchema = successResponse(
  AdminCustomerSchema,
).meta({ id: "AdminCustomerResponse" });

const OrderStatusCountsSchema = z
  .object({
    pending: z.int().nonnegative(),
    paid: z.int().nonnegative(),
    shipped: z.int().nonnegative(),
    delivered: z.int().nonnegative(),
    cancelled: z.int().nonnegative(),
    partially_refunded: z.int().nonnegative(),
    refunded: z.int().nonnegative(),
  })
  .meta({ id: "OrderStatusCounts", description: "Every order by status" });

export const AdminCountsSchema = z
  .object({
    orders_by_status: OrderStatusCountsSchema,
    to_ship: z.int().nonnegative().describe("Paid orders"),
    oversold: z
      .int()
      .nonnegative()
      .describe("Paid orders with an item short of stock"),
    failed_emails: z.int().nonnegative(),
    out_of_stock: z
      .int()
      .nonnegative()
      .describe(
        "Blanks with fewer than 4 left, plus unlinked variants under 4",
      ),
  })
  .meta({ id: "AdminCounts", description: "What's waiting on the admin" });
export type AdminCounts = z.infer<typeof AdminCountsSchema>;

export const AdminCountsResponseSchema = successResponse(
  AdminCountsSchema,
).meta({ id: "AdminCountsResponse" });

export const StockLevelSchema = z
  .enum(["out", "low", "in"])
  .meta({ id: "StockLevel", description: "None, 1 to 3, or more than 3" });
export type StockLevel = z.infer<typeof StockLevelSchema>;

export const AdminInventoryRowSchema = z
  .object({
    variant_id: Uuid,
    product_id: Uuid,
    product_name: z.string(),
    sku: z.string().nullable(),
    stock: z.int().nonnegative(),
    selling_price: Cents,
    is_active: z.boolean(),
    product_active: z.boolean(),
    image: z.string().describe("The variant's first image, else the product's"),
    options: z.array(VariantOptionSchema),
    blank_id: Uuid.nullable(),
    blank_name: z.string().nullable(),
    blank_stock: z
      .int()
      .nonnegative()
      .nullable()
      .describe("Linked blank stock; null when the variant has no blank"),
  })
  .meta({ id: "AdminInventoryRow" });
export type AdminInventoryRow = z.infer<typeof AdminInventoryRowSchema>;

// A page of rows with counts beside them, so not paginatedResponse.
export const AdminInventoryResponseSchema = MessageResponseSchema.extend({
  meta: PaginationMetaSchema,
  data: z
    .object({
      rows: z.array(AdminInventoryRowSchema),
      counts: z
        .object({
          out_of_stock: z.int().nonnegative(),
          low: z.int().nonnegative(),
          in_stock: z.int().nonnegative(),
        })
        .describe("Per stock level, for the other filters"),
    })
    .meta({ id: "AdminInventory" }),
}).meta({ id: "AdminInventoryResponse" });
export type AdminInventoryResponse = z.infer<
  typeof AdminInventoryResponseSchema
>;

export const EmailStatusSchema = z
  .enum(["pending", "sent", "failed"])
  .meta({ id: "EmailStatus" });
export type EmailStatus = z.infer<typeof EmailStatusSchema>;

export const AdminEmailSchema = z
  .object({
    id: Uuid,
    kind: z.enum(["order_confirmed", "order_shipped", "order_refunded"]),
    status: EmailStatusSchema,
    attempts: z.int().nonnegative(),
    last_error: z.string().nullable(),
    created_at: Timestamp,
    sent_at: Timestamp.nullable(),
    next_attempt_at: Timestamp.describe("When a pending one is tried next"),
    requeued_at: Timestamp.nullable().describe("When it was last sent again"),
    order_number: z.int().positive(),
    email: z.string().describe("The order's email, where it goes"),
  })
  .meta({ id: "AdminEmail" });
export type AdminEmail = z.infer<typeof AdminEmailSchema>;

// A page of rows with counts beside them, so not paginatedResponse.
export const AdminEmailListResponseSchema = MessageResponseSchema.extend({
  meta: PaginationMetaSchema,
  data: z
    .object({
      rows: z.array(AdminEmailSchema),
      counts: z.object({
        pending: z.int().nonnegative(),
        sent: z.int().nonnegative(),
        failed: z.int().nonnegative(),
      }),
    })
    .meta({ id: "AdminEmailList" }),
}).meta({ id: "AdminEmailListResponse" });

export const AdminEmailResponseSchema = successResponse(AdminEmailSchema).meta({
  id: "AdminEmailResponse",
});

/** Sort direction for the admin tables. */
export const SortDirSchema = z.enum(["asc", "desc"]).meta({ id: "SortDir" });
export type SortDir = z.infer<typeof SortDirSchema>;

export const OrderSortSchema = z
  .enum(["created", "total"])
  .meta({ id: "OrderSort", description: "created by default" });
export type OrderSort = z.infer<typeof OrderSortSchema>;

export const ProductSortSchema = z
  .enum(["created", "updated", "name", "price", "stock"])
  .meta({ id: "ProductSort", description: "created by default" });
export type ProductSort = z.infer<typeof ProductSortSchema>;

export const CustomerSortSchema = z
  .enum(["joined", "orders", "spend"])
  .meta({ id: "CustomerSort", description: "joined by default" });
export type CustomerSort = z.infer<typeof CustomerSortSchema>;

export const AdminUserSortSchema = z
  .enum(["joined", "name", "role"])
  .meta({ id: "AdminUserSort", description: "joined by default" });
export type AdminUserSort = z.infer<typeof AdminUserSortSchema>;

export const CouponSortSchema = z
  .enum(["created", "code", "value", "min", "uses"])
  .meta({ id: "CouponSort", description: "created by default" });
export type CouponSort = z.infer<typeof CouponSortSchema>;

export const ReferralSortSchema = z
  .enum(["created", "referrer", "friend", "credit", "status"])
  .meta({ id: "ReferralSort", description: "created by default" });
export type ReferralSort = z.infer<typeof ReferralSortSchema>;

export const InventorySortSchema = z
  .enum(["stock", "name", "sku", "price"])
  .meta({ id: "InventorySort", description: "stock by default" });
export type InventorySort = z.infer<typeof InventorySortSchema>;

export const AdminSearchSchema = z
  .object({
    orders: z.array(AdminOrderRowSchema),
    products: z.array(
      z.object({
        id: Uuid,
        name: z.string(),
        is_active: z.boolean(),
        image: z.string(),
      }),
    ),
    customers: z.array(AdminCustomerRowSchema),
  })
  .meta({ id: "AdminSearch", description: "Up to 5 of each" });
export type AdminSearch = z.infer<typeof AdminSearchSchema>;

export const AdminSearchResponseSchema = successResponse(
  AdminSearchSchema,
).meta({ id: "AdminSearchResponse" });

export const AdminUserSchema = z
  .object({
    id: Uuid,
    name: z.string(),
    email: z.string(),
    role: z.enum(["admin", "customer"]),
    created_at: Timestamp,
  })
  .meta({
    id: "AdminUser",
    description:
      "A registered account: a shopper, or someone who can use the admin.",
  });
export type AdminUser = z.infer<typeof AdminUserSchema>;

export const AdminUserListResponseSchema = MessageResponseSchema.extend({
  data: z.array(AdminUserSchema),
  meta: PaginationMetaSchema.extend({
    admin_count: z.int().nonnegative(),
  }),
}).meta({ id: "AdminUserListResponse" });

export const AdminUserResponseSchema = successResponse(AdminUserSchema).meta({
  id: "AdminUserResponse",
});

export const AddAdminBodySchema = z
  .object({
    email: z.email("Enter a valid email address").max(254),
  })
  .meta({
    id: "AddAdminBody",
    description: "The email of an existing account to make an admin.",
  });
export type AddAdminBody = z.infer<typeof AddAdminBodySchema>;

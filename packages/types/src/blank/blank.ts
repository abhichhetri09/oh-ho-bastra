import { z } from "zod";
import { Cents, successResponse, Timestamp, Uuid } from "../api/response";
import { VariantOptionSchema } from "../product/product";

// Blanks: plain garments kept in stock and printed to order. Every variant
// linked to a blank shares its stock, so selling one print of a Black / M
// tee takes a unit from all the prints on Black / M.

export const BlankSchema = z
  .object({
    id: Uuid,
    name: z.string(),
    stock: z.int().nonnegative(),
    received: z
      .int()
      .nonnegative()
      .describe(
        "Pieces ever added to this blank. Remaining stock plus units sold or still held by an order",
      ),
    garment: z
      .string()
      .nullable()
      .describe("The garment it is one colour and size of, if any"),
    options: z
      .array(VariantOptionSchema)
      .describe("Its option values (Colour, Size), given to its variants"),
    price: Cents.nullable().describe("The usual price of a print on it"),
    unit_cost: Cents.nullable().describe(
      "What one piece costs to buy now, in cents. Not the product's selling price",
    ),
    spent: z
      .int()
      .nonnegative()
      .describe(
        "Cents spent on this blank: pieces received times its purchased price when that price is set, otherwise the sum of saved purchases",
      ),
    created_at: Timestamp,
    updated_at: Timestamp,
  })
  .meta({
    id: "Blank",
    description:
      "A plain garment whose stock its variants share (printed to order).",
  });
export type Blank = z.infer<typeof BlankSchema>;

export const AdminBlankSchema = BlankSchema.extend({
  variant_count: z.int().nonnegative().describe("Variants drawing on it"),
  sold: z
    .int()
    .nonnegative()
    .describe(
      "Pieces sold from this blank: paid orders, minus shortfalls and restocked refunds",
    ),
}).meta({ id: "AdminBlank" });
export type AdminBlank = z.infer<typeof AdminBlankSchema>;

export const BlankBodySchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    stock: z.int().min(0).max(10_000),
    price: z
      .int()
      .positive()
      .max(100_000_000)
      .nullable()
      .optional()
      .describe("The usual price of a print on it, in cents; null for none"),
    unit_cost: z
      .int()
      .positive()
      .max(100_000_000)
      .nullable()
      .optional()
      .describe(
        "What one piece costs to buy, in cents. Left out, the saved cost stays",
      ),
    garment: z
      .string()
      .trim()
      .min(1)
      .max(60)
      .nullable()
      .optional()
      .describe(
        "The garment it is one colour and size of. On create, its own name when left out",
      ),
    options: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(20),
          value: z.string().trim().min(1).max(20),
          type: z.enum(["text", "color"]),
        }),
      )
      .max(3)
      .optional()
      .describe("Its option values (Colour, Size), given to its variants"),
  })
  .refine(
    (b) =>
      new Set(b.options?.map((o) => o.name)).size === (b.options?.length ?? 0),
    {
      path: ["options"],
      message: "Options must not repeat",
      params: { code: "DUPLICATE_ITEM" },
    },
  )
  .meta({
    id: "BlankBody",
    description:
      "The blank's name (unique, ignoring case), its counted stock (an absolute value), which every variant on it takes, its usual price, and the garment it belongs to with its options. A blank without options must be its garment's only one.",
  });
export type BlankBody = z.infer<typeof BlankBodySchema>;

export const BlankListResponseSchema = successResponse(
  z.array(AdminBlankSchema).describe("By name"),
).meta({ id: "BlankListResponse" });
export type BlankListResponse = z.infer<typeof BlankListResponseSchema>;

export const BlankResponseSchema = successResponse(BlankSchema).meta({
  id: "BlankResponse",
});
export type BlankResponse = z.infer<typeof BlankResponseSchema>;

/** Every combination of the option lists, in order (the first varies slowest). */
export function combinations<T>(lists: T[][]): T[][] {
  return lists.reduce<T[][]>(
    (acc, list) => acc.flatMap((combo) => list.map((v) => [...combo, v])),
    [[]],
  );
}

const GarmentOptionSchema = z.object({
  name: z.string().trim().min(2).max(20),
  type: z.enum(["text", "color"]),
  values: z
    .array(z.string().trim().min(1).max(20))
    .min(1)
    .max(30)
    .refine((v) => new Set(v).size === v.length, {
      message: "Values must not repeat",
      params: { code: "DUPLICATE_ITEM" },
    }),
});

export const GarmentBodySchema = z
  .object({
    garment: z.string().trim().min(1).max(60),
    options: z
      .array(GarmentOptionSchema)
      .min(1)
      .max(3)
      .refine((o) => new Set(o.map((x) => x.name)).size === o.length, {
        message: "Options must not repeat",
        params: { code: "DUPLICATE_ITEM" },
      }),
    unit_cost: z
      .int()
      .positive()
      .max(100_000_000)
      .optional()
      .describe(
        "What one piece costs to buy, in cents, when a colour and size does not name its own",
      ),
    stock: z
      .int()
      .min(0)
      .max(10_000)
      .describe(
        "The count a new blank starts with when counts does not name it",
      ),
    counts: z
      .array(
        z.object({
          values: z
            .array(z.string().trim().min(1).max(20))
            .min(1)
            .max(3)
            .describe("The option values, in the same order as options"),
          stock: z.int().min(0).max(10_000),
          unit_cost: z
            .int()
            .positive()
            .max(100_000_000)
            .optional()
            .describe("What this colour and size costs to buy, in cents"),
        }),
      )
      .max(200)
      .optional()
      .describe(
        "Stock and purchased price for a colour and size. A combination left out uses stock and unit_cost. A blank already in this garment takes this count. A blank of that name that is not in the garment yet keeps its own count.",
      ),
  })
  .refine((b) => b.options.reduce((n, o) => n * o.values.length, 1) <= 200, {
    path: ["options"],
    message: "At most 200 colour and size combinations",
    params: { code: "OUT_OF_RANGE" },
  })
  .superRefine((b, ctx) => {
    if (!b.counts) {
      if (b.unit_cost == null) {
        ctx.addIssue({
          code: "custom",
          path: ["unit_cost"],
          message: "Each colour and size needs a purchased price",
          params: { code: "REQUIRED" },
        });
      }
      return;
    }
    const allowed = new Set(
      combinations(b.options.map((o) => o.values)).map((c) => c.join("|")),
    );
    const seen = new Set<string>();
    b.counts.forEach((count, i) => {
      const key = count.values.join("|");
      if (
        count.values.length !== b.options.length ||
        !allowed.has(key) ||
        seen.has(key)
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["counts", i, "values"],
          message: "Each count must name one colour and size of this garment",
          params: { code: "INVALID_VALUE" },
        });
      }
      seen.add(key);
    });
    const priced = new Map(
      (b.counts ?? []).map((count) => [
        count.values.join("|"),
        count.unit_cost,
      ]),
    );
    for (const combo of combinations(b.options.map((o) => o.values))) {
      if (priced.get(combo.join("|")) == null && b.unit_cost == null) {
        ctx.addIssue({
          code: "custom",
          path: ["unit_cost"],
          message: "Each colour and size needs a purchased price",
          params: { code: "REQUIRED" },
        });
        break;
      }
    }
  })
  .meta({
    id: "GarmentBody",
    description:
      'A garment and its options: one blank is made per combination, named "Garment, Black, M". Each colour and size can have its own purchased price; unit_cost is the price for any combination that does not name one. A blank already in this garment takes the count sent for it. A blank of that name that is not in the garment yet joins it and keeps its stock. counts sets the stock and price of each combination.',
  });
export type GarmentBody = z.infer<typeof GarmentBodySchema>;

export const GarmentSchema = z
  .object({
    garment: z.string(),
    blank_count: z.int().nonnegative(),
    size_guide_url: z
      .url()
      .nullable()
      .describe("This garment's size chart; null uses the store default."),
  })
  .meta({ id: "Garment" });
export type Garment = z.infer<typeof GarmentSchema>;

export const GarmentSizeGuideBodySchema = z
  .object({
    garment: z.string().trim().min(1).max(60),
    size_guide_url: z
      .url({ protocol: /^https$/, error: "Upload the size guide again" })
      .max(500, "Upload the size guide again")
      .nullish()
      .describe(
        "An uploaded image's https URL; null or left out uses the store default.",
      ),
  })
  .meta({
    id: "GarmentSizeGuideBody",
    description: "Replaces one garment's size chart.",
  });
export type GarmentSizeGuideBody = z.infer<typeof GarmentSizeGuideBodySchema>;

export const GarmentSizeGuideResponseSchema = successResponse(
  z.object({
    garment: z.string(),
    size_guide_url: z.url().nullable(),
  }),
).meta({ id: "GarmentSizeGuideResponse" });
export type GarmentSizeGuideResponse = z.infer<
  typeof GarmentSizeGuideResponseSchema
>;

export const GarmentListResponseSchema = successResponse(
  z.array(GarmentSchema).describe("By name"),
).meta({ id: "GarmentListResponse" });
export type GarmentListResponse = z.infer<typeof GarmentListResponseSchema>;

export const GarmentResponseSchema = successResponse(
  z.array(BlankSchema).describe("The garment's blanks"),
).meta({ id: "GarmentResponse" });
export type GarmentResponse = z.infer<typeof GarmentResponseSchema>;

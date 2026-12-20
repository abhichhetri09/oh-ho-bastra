import { z } from "zod";
import { successResponse, Timestamp, Uuid } from "../api/response";

// Home slides: pictures the admin puts on the landing page, as a carousel
// of offer banners, custom-print notes, and similar.

export const MAX_HOME_SLIDES = 8;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => value || null);

/** A shop path (`/shop`) or an https link; empty means the slide isn't a link. */
const SlideHref = optionalText(300).refine(
  (value) =>
    value === null ||
    value.startsWith("/") ||
    value.startsWith("https://") ||
    value.startsWith("http://"),
  { message: "Use a path like /shop or a full link" },
);

export const HomeSlideSchema = z
  .object({
    id: Uuid,
    image: z.url(),
    title: z.string(),
    body: z.string().nullable(),
    href: z.string().nullable(),
  })
  .meta({
    id: "HomeSlide",
    description: "An active landing-page slide, as shoppers see it.",
  });
export type HomeSlide = z.infer<typeof HomeSlideSchema>;

export const AdminHomeSlideSchema = HomeSlideSchema.extend({
  image_public_id: z.string(),
  position: z.int().nonnegative(),
  is_active: z.boolean(),
  created_at: Timestamp,
  updated_at: Timestamp,
}).meta({ id: "AdminHomeSlide" });
export type AdminHomeSlide = z.infer<typeof AdminHomeSlideSchema>;

export const HomeSlideBodySchema = z
  .object({
    image: z.url(),
    image_public_id: z.string().trim().min(1),
    title: z.string().trim().min(1).max(80),
    body: optionalText(200),
    href: SlideHref,
    is_active: z.boolean().optional(),
  })
  .meta({
    id: "HomeSlideBody",
    description:
      "A slide's picture (a Cloudinary upload), title, optional line of copy, optional link, and whether shoppers see it.",
  });
export type HomeSlideBody = z.infer<typeof HomeSlideBodySchema>;

export const HomeSlideOrderBodySchema = z
  .object({
    ids: z
      .array(Uuid)
      .min(1)
      .max(MAX_HOME_SLIDES)
      .refine((ids) => new Set(ids).size === ids.length, {
        message: "Each slide can appear only once",
      }),
  })
  .meta({
    id: "HomeSlideOrderBody",
    description: "Every slide's id, in the order shoppers should see them.",
  });
export type HomeSlideOrderBody = z.infer<typeof HomeSlideOrderBodySchema>;

export const HomeSlideListResponseSchema = successResponse(
  z.array(HomeSlideSchema),
).meta({ id: "HomeSlideListResponse" });

export const AdminHomeSlideListResponseSchema = successResponse(
  z.array(AdminHomeSlideSchema),
).meta({ id: "AdminHomeSlideListResponse" });

export const AdminHomeSlideResponseSchema = successResponse(
  AdminHomeSlideSchema,
).meta({ id: "AdminHomeSlideResponse" });

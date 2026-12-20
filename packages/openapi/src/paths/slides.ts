import { z } from "zod";
import { Uuid } from "@repo/types";
import { schemas } from "../schemas.ts";
import { body, operation } from "./shared.ts";

const tag = "Slides";
const adminTag = "Admin";
const id = z.object({ slideID: Uuid });
const notFound = "No such slide (SLIDE_NOT_FOUND)";
const slide = {
  status: 200 as const,
  description: "The slide as it now is",
  schema: schemas.AdminHomeSlideResponseSchema,
};

export function registerSlidePaths() {
  operation({
    method: "get",
    path: "/api/v1/slides",
    operationId: "listHomeSlides",
    tag,
    summary: "Landing-page slides",
    description:
      "Active slides in order: offer banners, custom-print notes, and similar pictures the admin added.",
    success: {
      status: 200,
      description: "Slides fetched",
      schema: schemas.HomeSlideListResponseSchema,
    },
  });

  operation({
    method: "get",
    path: "/api/v1/admin/slides",
    operationId: "adminListSlides",
    tag: adminTag,
    summary: "Home slides",
    description: "Every slide, hidden ones too, in order.",
    auth: "admin",
    success: {
      status: 200,
      description: "Slides fetched",
      schema: schemas.AdminHomeSlideListResponseSchema,
    },
  });

  operation({
    method: "post",
    path: "/api/v1/admin/slides",
    operationId: "adminCreateSlide",
    tag: adminTag,
    summary: "Add a home slide",
    auth: "admin",
    request: body(schemas.HomeSlideBodySchema),
    success: { ...slide, status: 201, description: "Slide created" },
    errors: {
      400: "Invalid body, or a picture that isn't an admin upload (VALIDATION_FAILED)",
      409: "Already 8 slides (SLIDES_FULL)",
    },
  });

  operation({
    method: "put",
    path: "/api/v1/admin/slides/order",
    operationId: "adminOrderSlides",
    tag: adminTag,
    summary: "Reorder home slides",
    auth: "admin",
    request: body(schemas.HomeSlideOrderBodySchema),
    success: {
      status: 200,
      description: "Slides in the new order",
      schema: schemas.AdminHomeSlideListResponseSchema,
    },
    errors: {
      400: "Invalid body, or the ids aren't every slide (VALIDATION_FAILED, INVALID_SLIDE_ORDER)",
    },
  });

  operation({
    method: "put",
    path: "/api/v1/admin/slides/{slideID}",
    operationId: "adminUpdateSlide",
    tag: adminTag,
    summary: "Change a home slide",
    auth: "admin",
    request: { params: id, ...body(schemas.HomeSlideBodySchema) },
    success: { ...slide, description: "Slide saved" },
    errors: {
      400: "Invalid id or body (INVALID_SLIDE_ID, VALIDATION_FAILED)",
      404: notFound,
    },
  });

  operation({
    method: "delete",
    path: "/api/v1/admin/slides/{slideID}",
    operationId: "adminDeleteSlide",
    tag: adminTag,
    summary: "Delete a home slide",
    auth: "admin",
    request: { params: id },
    success: {
      status: 200,
      description: "Slide deleted",
      schema: schemas.MessageResponseSchema,
    },
    errors: {
      400: "Invalid id (INVALID_SLIDE_ID)",
      404: notFound,
    },
  });
}

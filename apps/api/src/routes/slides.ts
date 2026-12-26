import type { Request, Response } from "express";
import {
  HomeSlideBodySchema,
  HomeSlideOrderBodySchema,
  MAX_HOME_SLIDES,
  type HomeSlideBody,
} from "@repo/types";
import {
  adminListHomeSlides,
  countHomeSlides,
  createHomeSlide,
  deleteHomeSlide,
  getHomeSlide,
  listHomeSlides,
  setHomeSlidePosition,
  updateHomeSlide,
} from "../db/gen";
import { withTx } from "../db/pool";
import type { Deps } from "../deps";
import { requireAuth, requireRole } from "../http/middleware";
import { pathUuid } from "../http/params";
import { fail, ok, validationFailed } from "../http/response";
import type { Group } from "../http/router";
import { parseBody } from "../http/validate";
import { log } from "../log";
import type { ImageStore } from "../services/r2";

// Landing-page slides: offer banners, custom-print notes, and similar
// pictures. Shoppers see the active ones; the admin adds, edits, hides,
// reorders and deletes them.

const slideId = (req: Request, res: Response) =>
  pathUuid(req, res, "slideID", "INVALID_SLIDE_ID", "slide ID");

const notFound = (res: Response) =>
  fail(res, 404, "SLIDE_NOT_FOUND", "Slide not found");

/** The stored fields: a new slide is shown unless the admin hid it. */
const slideParams = (body: HomeSlideBody, isActive: boolean) => ({
  image: body.image,
  image_public_id: body.image_public_id,
  title: body.title,
  body: body.body ?? null,
  href: body.href ?? null,
  is_active: body.is_active ?? isActive,
});

function rejectForeignImage(
  res: Response,
  store: ImageStore | null,
  body: HomeSlideBody,
) {
  if (store?.owns(body.image, body.image_public_id)) return false;
  validationFailed(res, [
    {
      code: "INVALID_VALUE",
      field: "image",
      message: "Upload the picture from the admin",
    },
  ]);
  return true;
}

async function dropImage(store: ImageStore | null, publicId: string) {
  if (!store) return;
  try {
    await store.deleteImage(publicId);
  } catch (err) {
    log.warn("r2: delete slide image", {
      public_id: publicId,
      err: err instanceof Error ? err.message : String(err),
    });
  }
}

export function slideRoutes(api: Group, deps: Deps) {
  const { db, cfg, images: store } = deps;

  /** Active slides, in order. An empty list hides the carousel. */
  api.get("/slides", async (_req, res) => {
    ok(res, 200, "Slides fetched", await listHomeSlides(db));
  });

  const admin = api.group(
    "/admin/slides",
    requireAuth(cfg),
    requireRole("admin"),
  );

  admin.get("", async (_req, res) => {
    ok(res, 200, "Slides fetched", await adminListHomeSlides(db));
  });

  admin.post("", async (req, res) => {
    const body = parseBody(HomeSlideBodySchema, req, res);
    if (!body) return;
    if (rejectForeignImage(res, store, body)) return;
    if (((await countHomeSlides(db))?.count ?? 0) >= MAX_HOME_SLIDES) {
      fail(
        res,
        409,
        "SLIDES_FULL",
        `The home page holds ${MAX_HOME_SLIDES} slides`,
      );
      return;
    }
    const created = await createHomeSlide(db, slideParams(body, true));
    if (!created) throw new Error("create slide returned no row");
    ok(res, 201, "Slide created", created);
  });

  /** Every slide's id, in the order shoppers should see them. */
  admin.put("/order", async (req, res) => {
    const body = parseBody(HomeSlideOrderBodySchema, req, res);
    if (!body) return;
    const current = await adminListHomeSlides(db);
    const have = new Set(current.map((s) => s.id));
    if (
      body.ids.length !== current.length ||
      body.ids.some((id) => !have.has(id))
    ) {
      fail(
        res,
        400,
        "INVALID_SLIDE_ORDER",
        "Send every slide's id, in the new order",
      );
      return;
    }
    await withTx(db, async (tx) => {
      for (const [position, id] of body.ids.entries()) {
        await setHomeSlidePosition(tx, { id, position });
      }
    });
    ok(res, 200, "Slides reordered", await adminListHomeSlides(db));
  });

  admin.put("/:slideID", async (req, res) => {
    const id = slideId(req, res);
    if (!id) return;
    const body = parseBody(HomeSlideBodySchema, req, res);
    if (!body) return;
    if (rejectForeignImage(res, store, body)) return;
    const existing = await getHomeSlide(db, id);
    if (!existing) return notFound(res);
    const updated = await updateHomeSlide(db, {
      id,
      ...slideParams(body, existing.is_active),
    });
    if (!updated) return notFound(res);
    if (
      existing.image_public_id !== updated.image_public_id &&
      store?.owns(existing.image, existing.image_public_id)
    ) {
      void dropImage(store, existing.image_public_id);
    }
    ok(res, 200, "Slide saved", updated);
  });

  admin.delete("/:slideID", async (req, res) => {
    const id = slideId(req, res);
    if (!id) return;
    const deleted = await deleteHomeSlide(db, id);
    if (!deleted) return notFound(res);
    if (store?.owns(deleted.image, deleted.image_public_id)) {
      void dropImage(store, deleted.image_public_id);
    }
    ok(res, 200, "Slide deleted");
  });
}

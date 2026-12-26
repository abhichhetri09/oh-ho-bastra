import { UploadBodySchema } from "@repo/types";
import { adminProductRoutes } from "../catalog-admin/products";
import { adminSaleRoutes } from "../catalog-admin/sale";
import { adminVariantRoutes } from "../catalog-admin/variants";
import type { Deps } from "../deps";
import { requireAuth, requireRole } from "../http/middleware";
import { internal, ok } from "../http/response";
import type { Group } from "../http/router";
import { parseBody } from "../http/validate";

// The admin catalog: products, their variants, mass sales and presigned
// image uploads. All admin-only.

export function adminCatalogRoutes(api: Group, deps: Deps) {
  const { cfg, images } = deps;
  const adminOnly = [requireAuth(cfg), requireRole("admin")];

  adminProductRoutes(api.group("/admin/products", ...adminOnly), deps);
  adminSaleRoutes(api.group("/admin/products/sale", ...adminOnly), deps);
  adminVariantRoutes(
    api.group("/admin/products/:productID/variants", ...adminOnly),
    deps,
  );

  /**
   * A presigned PUT for one direct browser upload to R2 (valid for an
   * hour), so image bytes never pass through us.
   */
  api.group("/admin", ...adminOnly).post("/uploads", async (req, res) => {
    const body = parseBody(UploadBodySchema, req, res);
    if (!body) return;
    try {
      const ticket = await images.createUpload(body.content_type);
      ok(res, 200, "Upload ready", ticket);
    } catch (err) {
      internal(req, res, "failed to prepare upload", err);
    }
  });
}

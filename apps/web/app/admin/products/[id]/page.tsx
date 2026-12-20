import type { Metadata } from "next";
import { ProductEditor } from "@/modules/admin/components/product-editor";

export const metadata: Metadata = { title: "Edit product" };

export default async function AdminProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ variant?: string | string[] }>;
}) {
  const [{ id }, { variant }] = await Promise.all([params, searchParams]);
  // ?variant= opens that variant's edit dialog (low stock links here).
  const openVariantId = Array.isArray(variant) ? variant[0] : variant;
  return <ProductEditor productId={id} openVariantId={openVariantId} />;
}

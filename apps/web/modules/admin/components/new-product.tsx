"use client";

import { useRouter } from "next/navigation";
import { AdminPageHeader } from "./page-header";
import { BackToProducts } from "./product-editor";
import { ProductForm } from "./product-form";
import { Panel } from "./panel";

/** The create page: the product form, with the variants box waiting under it. */
export function NewProduct() {
  const router = useRouter();

  return (
    <>
      <BackToProducts />
      <AdminPageHeader
        eyebrow="Catalog"
        title="New product"
        description="Save the product, then add its variants below."
      />
      <div className="space-y-6">
        <ProductForm
          onCreated={(saved) =>
            router.replace(`/admin/products/${saved.id}#variants`)
          }
        />
        {/* Variants are stored on a product, so this box waits for the first save. */}
        <Panel id="variants" title="Variants" hint="0">
          <div className="py-7 text-center">
            <p className="font-serif text-2xl">No variants yet.</p>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
              Save the product first. Then add its prices, stock and options
              here.
            </p>
          </div>
        </Panel>
      </div>
    </>
  );
}

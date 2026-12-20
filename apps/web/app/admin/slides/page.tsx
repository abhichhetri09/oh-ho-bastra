import type { Metadata } from "next";
import { AdminPageHeader } from "@/modules/admin/components/page-header";
import { SlidesManager } from "@/modules/admin/components/slides-manager";

export const metadata: Metadata = { title: "Home slides" };

export default function AdminSlidesPage() {
  return (
    <>
      <AdminPageHeader
        eyebrow="Store"
        title="Home slides"
        description="Pictures on the landing page, under the hero: offer banners, custom-print notes, and similar. Shoppers see the ones that are on, in this order."
      />
      <SlidesManager />
    </>
  );
}

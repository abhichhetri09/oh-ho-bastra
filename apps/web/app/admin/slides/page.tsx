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
        description="The first slide that is on is the hero picture. Later slides that are on show under it. With none on, the home page uses the default t-shirt photo."
      />
      <SlidesManager />
    </>
  );
}

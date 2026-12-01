import type { Metadata } from "next";
import { BlanksManager } from "@/modules/admin/components/blanks-manager";
import { AdminPageHeader } from "@/modules/admin/components/page-header";

export const metadata: Metadata = { title: "Blanks" };

export default function AdminBlanksPage() {
  return (
    <>
      <AdminPageHeader
        eyebrow="Catalog"
        title="Blanks"
        description="The plain tees, hoodies and bags you print your designs on, and how many of each you have. When something sells, its count here goes down by one, whichever design was printed on it."
      />
      <BlanksManager />
    </>
  );
}

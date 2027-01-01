import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { storeSizeGuide } from "@/lib/theme-server";
import { BlanksManager } from "@/modules/admin/components/blanks-manager";
import { AdminPageHeader } from "@/modules/admin/components/page-header";

export const metadata: Metadata = { title: "Blanks" };

export default async function AdminBlanksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const stock = (await searchParams).stock;
  const low = (Array.isArray(stock) ? stock[0] : stock) === "low";
  const sizeGuide = await storeSizeGuide();
  return (
    <>
      <AdminPageHeader
        eyebrow="Catalog"
        title="Blanks"
        description="The plain tees, hoodies and bags you print your designs on, and how many of each you have. When something sells, its count here goes down by one, whichever design was printed on it."
        actions={
          <Link
            href="/admin/blanks/inventory"
            className={buttonVariants({ variant: "outline" })}
          >
            Blank stock
          </Link>
        }
      />
      <BlanksManager initialLow={low} storeSizeGuide={sizeGuide} />
    </>
  );
}

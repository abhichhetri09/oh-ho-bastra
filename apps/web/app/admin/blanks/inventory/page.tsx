import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { BlankInventory } from "@/modules/admin/components/blank-inventory";
import { AdminPageHeader } from "@/modules/admin/components/page-header";

export const metadata: Metadata = { title: "Blank stock" };

export default function AdminBlankInventoryPage() {
  return (
    <>
      <AdminPageHeader
        eyebrow="Catalog"
        title="Blank stock"
        description="How many plain pieces are in stock, how many have sold, and what is left on the shelf. Each colour and size is counted once, whichever design was printed on it."
        actions={
          <Link
            href="/admin/blanks"
            className={buttonVariants({ variant: "outline" })}
          >
            Manage blanks
          </Link>
        }
      />
      <BlankInventory />
    </>
  );
}

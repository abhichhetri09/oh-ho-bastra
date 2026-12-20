import type { Metadata } from "next";
import { AdminPageHeader } from "@/modules/admin/components/page-header";
import { ReferralsTable } from "@/modules/admin/components/referrals-table";
import {
  adminReferralsSearch,
  parseAdminReferralFilters,
} from "@/modules/admin/lib/order-filters";

export const metadata: Metadata = { title: "Referrals" };

export default async function AdminReferralsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = parseAdminReferralFilters(await searchParams);
  return (
    <>
      <AdminPageHeader
        eyebrow="Sales"
        title="Referrals"
        description="Friends' first orders through a customer's link. The referrer's credit pays out once the order has arrived and the wait in Settings → Referrals has passed; a refund before then cancels it."
      />
      <ReferralsTable key={adminReferralsSearch(filters)} initial={filters} />
    </>
  );
}

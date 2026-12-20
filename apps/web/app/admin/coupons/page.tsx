import type { Metadata } from "next";
import { CouponsManager } from "@/modules/admin/components/coupons-manager";
import { AdminPageHeader } from "@/modules/admin/components/page-header";
import {
  adminCouponsSearch,
  parseAdminCouponFilters,
} from "@/modules/admin/lib/order-filters";

export const metadata: Metadata = { title: "Coupons" };

export default async function AdminCouponsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = parseAdminCouponFilters(await searchParams);
  return (
    <>
      <AdminPageHeader
        eyebrow="Sales"
        title="Coupons"
        description="Discount codes shoppers enter in their bag. A checkout that hasn't been paid yet holds its use until it's cancelled."
      />
      <CouponsManager key={adminCouponsSearch(filters)} initial={filters} />
    </>
  );
}

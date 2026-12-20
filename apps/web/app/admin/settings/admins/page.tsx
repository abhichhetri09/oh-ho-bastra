import type { Metadata } from "next";
import { AdminsManager } from "@/modules/admin/components/admins-manager";
import { SettingsSection } from "@/modules/admin/components/settings-section";
import {
  adminUsersSearch,
  parseAdminUserFilters,
} from "@/modules/admin/lib/order-filters";

export const metadata: Metadata = { title: "Admins · Settings" };

export default async function AdminAdminsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = parseAdminUserFilters(await searchParams);
  return (
    <SettingsSection page="admins">
      <AdminsManager key={adminUsersSearch(filters)} initial={filters} />
    </SettingsSection>
  );
}

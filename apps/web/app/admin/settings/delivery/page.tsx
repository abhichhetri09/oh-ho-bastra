import type { Metadata } from "next";
import { DeliverySettings } from "@/modules/admin/components/delivery-settings";
import { ProductCopySettings } from "@/modules/admin/components/product-copy-settings";
import { ReturnDaysSettings } from "@/modules/admin/components/return-days-settings";
import { SettingsSection } from "@/modules/admin/components/settings-section";
import {
  storeProductCopy,
  storeReturnDays,
  storeShipping,
} from "@/lib/theme-server";

export const metadata: Metadata = { title: "Delivery · Settings" };

export default async function AdminDeliveryPage() {
  const [shipping, returnDays, copy] = await Promise.all([
    storeShipping(),
    storeReturnDays(),
    storeProductCopy(),
  ]);
  return (
    <SettingsSection page="delivery">
      <div className="space-y-8">
        <DeliverySettings initial={shipping} />
        <ReturnDaysSettings initial={returnDays} />
        <ProductCopySettings
          key={returnDays}
          initial={copy}
          shipping={shipping}
          returnDays={returnDays}
        />
      </div>
    </SettingsSection>
  );
}

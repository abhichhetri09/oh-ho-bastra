"use client";

import { useRouter } from "next/navigation";
import { adminSetStoreSizeGuide } from "@/lib/api/client";
import sizeChart from "@/assets/size-chart/size-chart.jpg";
import { revalidateStoreSettings } from "../actions";
import { SizeGuideUpload } from "./size-guide-upload";

/**
 * The store-wide size chart: used on a product page when the selected
 * garment has no chart of its own. Null shows the built-in oversized
 * T-shirt chart.
 */
export function StoreSizeGuideSettings({
  initial,
  onSaved,
}: {
  initial: string | null;
  onSaved?: (url: string | null) => void;
}) {
  const router = useRouter();

  return (
    <section className="overflow-hidden rounded-panel border border-border bg-card">
      <div className="p-5 sm:p-6">
        <SizeGuideUpload
          title="Default size guide"
          description="Shown on a product when that garment has no chart of its own. A missing chart never blocks a sale."
          value={initial}
          fallback={sizeChart}
          fallbackLabel="Built-in oversized T-shirt chart"
          clearLabel="Use built-in chart"
          savedMessage="Default size guide saved"
          clearedMessage="Back to the built-in size guide"
          onSave={async (size_guide_url) => {
            const { data } = await adminSetStoreSizeGuide({
              body: { size_guide_url },
              throwOnError: true,
            });
            const saved = data.data.size_guide_url;
            onSaved?.(saved);
            await revalidateStoreSettings().catch(() => undefined);
            router.refresh();
            return saved;
          }}
        />
      </div>
    </section>
  );
}

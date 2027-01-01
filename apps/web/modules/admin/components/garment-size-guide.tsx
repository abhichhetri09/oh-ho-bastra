"use client";

import { useQueryClient } from "@tanstack/react-query";
import { adminSetGarmentSizeGuide } from "@/lib/api/client";
import sizeChart from "@/assets/size-chart/size-chart.jpg";
import { revalidateCatalog } from "../actions";
import { adminKeys } from "../keys";
import { SizeGuideUpload } from "./size-guide-upload";

/**
 * One garment's size chart. Empty uses the store default (or the built-in
 * chart when the store has none).
 */
export function GarmentSizeGuide({
  garment,
  value,
  storeDefault,
}: {
  garment: string;
  value: string | null;
  storeDefault: string | null;
}) {
  const queryClient = useQueryClient();

  return (
    <div className="border-t border-border px-5 py-4">
      <SizeGuideUpload
        compact
        title="Size guide"
        description="Shoppers see this chart on products printed on this garment. Leave it empty to use the store default."
        value={value}
        fallback={storeDefault ?? sizeChart}
        fallbackLabel={
          storeDefault ? "Using the store default" : "Using the built-in chart"
        }
        clearLabel="Use store default"
        savedMessage={`${garment} size guide saved`}
        clearedMessage={`${garment} now uses the store default`}
        onSave={async (size_guide_url) => {
          const { data } = await adminSetGarmentSizeGuide({
            body: { garment, size_guide_url },
            throwOnError: true,
          });
          await queryClient.invalidateQueries({
            queryKey: adminKeys.garments(),
          });
          void revalidateCatalog().catch(() => undefined);
          return data.data.size_guide_url;
        }}
      />
    </div>
  );
}

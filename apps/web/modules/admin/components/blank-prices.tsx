"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toCents } from "@/lib/money";

export type PricedBlank = {
  id: string;
  name: string;
  stock: number;
};

/**
 * A selling price for each blank a garment will print on. "Use price for
 * all" fills every box, then any one of them can be changed.
 */
export function BlankPrices({
  blanks,
  prices,
  fill,
  error,
  onFill,
  onPrice,
  onUseFill,
}: {
  blanks: PricedBlank[];
  prices: Record<string, string>;
  fill: string;
  error?: string;
  onFill: (value: string) => void;
  onPrice: (blankId: string, value: string) => void;
  onUseFill: () => void;
}) {
  if (blanks.length === 0) return null;
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          value={fill}
          inputMode="decimal"
          onChange={(e) => onFill(e.target.value.replace(/[^\d.,]/g, ""))}
          placeholder="Same price for all"
          aria-label="Same selling price for every blank"
          className="h-9 sm:max-w-40"
        />
        <Button type="button" variant="outline" size="sm" onClick={onUseFill}>
          Use price for all
        </Button>
      </div>
      <ul className="divide-y divide-border rounded-control border border-border">
        {blanks.map((blank) => (
          <li
            key={blank.id}
            className="flex items-center gap-3 px-3 py-2 text-sm"
          >
            <span className="min-w-0 flex-1 truncate">{blank.name}</span>
            <span className="shrink-0 font-mono text-[0.625rem] text-muted-foreground tabular-nums">
              {blank.stock} in stock
            </span>
            <label className="relative shrink-0">
              <span className="sr-only">Selling price for {blank.name}</span>
              <span className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-xs text-muted-foreground">
                €
              </span>
              <Input
                value={prices[blank.id] ?? ""}
                inputMode="decimal"
                onChange={(e) =>
                  onPrice(blank.id, e.target.value.replace(/[^\d.,]/g, ""))
                }
                placeholder="29.00"
                aria-invalid={Boolean(error)}
                className="h-9 w-24 pl-6 text-right tabular-nums"
              />
            </label>
          </li>
        ))}
      </ul>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

/** Cents for each blank, or null when any price is missing or not a price. */
export function blankPriceCents(
  blanks: { id: string }[],
  prices: Record<string, string>,
): { blank_id: string; selling_price: number }[] | null {
  const rows = blanks.map((blank) => ({
    blank_id: blank.id,
    selling_price: toCents((prices[blank.id] ?? "").replace(",", ".")),
  }));
  if (
    rows.length === 0 ||
    rows.some(
      (row) =>
        row.selling_price == null ||
        row.selling_price <= 0 ||
        row.selling_price > 100_000_000,
    )
  ) {
    return null;
  }
  return rows.map((row) => ({
    blank_id: row.blank_id,
    selling_price: row.selling_price!,
  }));
}

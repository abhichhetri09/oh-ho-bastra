"use client";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { toCents } from "@/lib/money";

export type PricedBlank = {
  id: string;
  name: string;
  stock: number;
};

/**
 * A selling price for each blank a garment will print on. "Use price for
 * all" fills every box, then any one of them can be changed. With
 * selection, a checkbox chooses which blanks become variants.
 */
export function BlankPrices({
  blanks,
  prices,
  fill,
  error,
  picked,
  locked,
  lockNotes,
  onFill,
  onPrice,
  onUseFill,
  onPick,
  onPickAll,
}: {
  blanks: PricedBlank[];
  prices: Record<string, string>;
  fill: string;
  error?: string;
  /** Blank ids that will be added. Omitted, every blank is included. */
  picked?: ReadonlySet<string>;
  /** Blanks the product already has. Shown, and not selectable. */
  locked?: ReadonlySet<string>;
  /** Note shown beside a locked blank. Defaults to Already added. */
  lockNotes?: Record<string, string>;
  onFill: (value: string) => void;
  onPrice: (blankId: string, value: string) => void;
  onUseFill: () => void;
  onPick?: (blankId: string, on: boolean) => void;
  onPickAll?: (on: boolean) => void;
}) {
  if (blanks.length === 0) return null;
  const choosing = picked != null && onPick != null;
  const open = blanks.filter((blank) => !locked?.has(blank.id));
  const pickedOpen = open.filter((blank) => picked?.has(blank.id)).length;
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
      {choosing && open.length > 0 && (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={pickedOpen === open.length}
            indeterminate={pickedOpen > 0 && pickedOpen < open.length}
            onCheckedChange={(on) => onPickAll?.(on === true)}
            aria-label="Select every blank"
          />
          Select all
        </label>
      )}
      <ul className="divide-y divide-border rounded-control border border-border">
        {blanks.map((blank) => {
          const held = locked?.has(blank.id) ?? false;
          const on = !held && (picked == null || picked.has(blank.id));
          return (
            <li
              key={blank.id}
              className="flex items-center gap-3 px-3 py-2 text-sm"
            >
              {choosing && (
                <Checkbox
                  checked={on}
                  disabled={held}
                  onCheckedChange={(next) => onPick?.(blank.id, next === true)}
                  aria-label={`Add ${blank.name}`}
                />
              )}
              <span className="min-w-0 flex-1 truncate">
                {blank.name}
                {held && (
                  <span className="ml-2 font-mono text-[0.625rem] text-muted-foreground">
                    {lockNotes?.[blank.id] ?? "Already added"}
                  </span>
                )}
              </span>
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
                  disabled={!on}
                  onChange={(e) =>
                    onPrice(blank.id, e.target.value.replace(/[^\d.,]/g, ""))
                  }
                  placeholder="29.00"
                  aria-invalid={Boolean(error) && on}
                  className="h-9 w-24 pl-6 text-right tabular-nums"
                />
              </label>
            </li>
          );
        })}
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

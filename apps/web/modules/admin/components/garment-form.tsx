"use client";

import { useEffect, useState } from "react";
import { CheckIcon } from "@phosphor-icons/react";
import { combinations, GarmentBodySchema, type GarmentBody } from "@repo/types";
import sizeChart from "@/assets/size-chart/size-chart.jpg";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { adminSaveGarment, adminSetGarmentSizeGuide } from "@/lib/api/client";
import { getApiError } from "@/lib/api/errors";
import { fromCents, toCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useAdminMutation } from "../hooks/use-admin-mutation";
import { adminKeys } from "../keys";
import { useAdminAttributes } from "../queries";
import { SizeGuideUpload } from "./size-guide-upload";

/** An existing garment to edit: its name, picked values and each item. */
export type GarmentDraft = {
  garment: string;
  // option list name → the values it comes in
  picked: Record<string, string[]>;
  // its blanks' option values, joined with "|", to tell new ones apart
  existing: string[];
  // each existing colour and size, keyed by those values joined with "|"
  items: Record<string, { stock: number; unitCost: number | null }>;
};

/**
 * Makes a garment's blanks in one go, or edits one: one blank per
 * combination of the values picked. Each colour and size has its own
 * count and purchase cost, including the ones already there.
 */
export function GarmentDialog({
  open,
  onClose,
  editing,
  storeSizeGuide = null,
  sizeGuideUrl = null,
}: {
  open: boolean;
  onClose: () => void;
  /** An existing garment, to add colours and sizes and set each item's count and price. */
  editing?: GarmentDraft | null;
  storeSizeGuide?: string | null;
  sizeGuideUrl?: string | null;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto p-6 sm:max-w-3xl">
        {/* Keyed so each opening starts from its garment (or blank). */}
        {open && (
          <GarmentForm
            key={editing?.garment ?? "new"}
            editing={editing ?? null}
            storeSizeGuide={storeSizeGuide}
            sizeGuideUrl={sizeGuideUrl}
            onDone={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function GarmentForm({
  editing,
  storeSizeGuide,
  sizeGuideUrl,
  onDone,
}: {
  editing: GarmentDraft | null;
  storeSizeGuide: string | null;
  sizeGuideUrl: string | null;
  onDone: () => void;
}) {
  const lists = useAdminAttributes();
  const [garment, setGarment] = useState(editing?.garment ?? "");
  const [picked, setPicked] = useState<Record<string, string[]>>(
    editing?.picked ?? {},
  );
  const [counts, setCounts] = useState<Record<string, string>>(() => {
    const next: Record<string, string> = {};
    for (const [key, item] of Object.entries(editing?.items ?? {})) {
      next[key] = String(item.stock);
    }
    return next;
  });
  const [prices, setPrices] = useState<Record<string, string>>(() => {
    const next: Record<string, string> = {};
    for (const [key, item] of Object.entries(editing?.items ?? {})) {
      if (item.unitCost) next[key] = fromCents(item.unitCost);
    }
    return next;
  });
  const [fill, setFill] = useState("");
  const [priceFill, setPriceFill] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [chart, setChart] = useState(sizeGuideUrl);
  const [chartTouched, setChartTouched] = useState(false);
  const [chartBusy, setChartBusy] = useState(false);

  // The garments query can finish after Edit is opened. Take the saved
  // chart then, unless this form already picked or cleared one.
  useEffect(() => {
    if (!chartTouched) setChart(sizeGuideUrl);
  }, [sizeGuideUrl, chartTouched]);

  const save = useAdminMutation({
    mutationFn: async (body: GarmentBody) => {
      const { data } = await adminSaveGarment({ body, throwOnError: true });
      // The chart can only be saved once the garment's blanks exist.
      if (chart !== sizeGuideUrl) {
        await adminSetGarmentSizeGuide({
          body: { garment: body.garment, size_guide_url: chart },
          throwOnError: true,
        });
      }
      return data.data;
    },
    success: (blanks, b) => `${b.garment}: ${blanks.length} blanks saved`,
    failure: "Couldn't save the garment.",
    quietOnFieldErrors: true,
    invalidate: [
      adminKeys.blanks(),
      adminKeys.garments(),
      adminKeys.products(),
      adminKeys.inventory(),
      adminKeys.stats(),
      adminKeys.counts(),
    ],
    onSuccess: onDone,
  });

  if (!lists.data) {
    return lists.isError ? (
      <p className="text-sm text-muted-foreground">
        The option lists couldn&apos;t load.
      </p>
    ) : (
      <Skeleton className="h-72" />
    );
  }

  const options = lists.data
    .map((a) => ({
      name: a.name,
      type: a.type,
      values: a.values
        .map((v) => v.value)
        .filter((v) => picked[a.name]?.includes(v)),
    }))
    .filter((o) => o.values.length > 0);
  const combos =
    options.length === 0 ? [] : combinations(options.map((o) => o.values));
  const name = garment.trim() || "Garment";
  const existing = new Set(editing?.existing ?? []);
  const fresh = combos.filter((c) => !existing.has(c.join("|")));
  const added = fresh.length;
  const swatches = new Map(
    lists.data.flatMap((list) =>
      list.values.flatMap((v) => (v.hex ? [[v.value, v.hex] as const] : [])),
    ),
  );

  function setCount(key: string, value: string) {
    setCounts((c) => ({ ...c, [key]: value.replace(/\D/g, "").slice(0, 5) }));
    setError(null);
  }

  function fillCounts() {
    const next = fill.trim() === "" ? "0" : fill;
    setCounts((c) => {
      const out = { ...c };
      for (const combo of combos) out[combo.join("|")] = next;
      return out;
    });
    setError(null);
  }

  function setPrice(key: string, value: string) {
    setPrices((p) => ({ ...p, [key]: value.replace(/[^\d.,]/g, "") }));
    setError(null);
  }

  function fillPrices() {
    const next = priceFill.trim();
    if (next === "") return;
    setPrices((p) => {
      const out = { ...p };
      for (const combo of combos) out[combo.join("|")] = next;
      return out;
    });
    setError(null);
  }

  function toggle(list: string, value: string) {
    setPicked((p) => {
      const now = p[list] ?? [];
      return {
        ...p,
        [list]: now.includes(value)
          ? now.filter((v) => v !== value)
          : [...now, value],
      };
    });
    setError(null);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const starting = combos.map((values) => {
      const key = values.join("|");
      const raw = counts[key]?.trim() ?? "";
      const cents = toCents((prices[key] ?? "").replace(",", "."));
      return {
        values,
        stock: raw === "" ? 0 : Number(raw),
        unit_cost: cents ?? NaN,
      };
    });
    if (starting.some((c) => !Number.isInteger(c.stock) || c.stock > 10_000)) {
      setError("How many you have must be a number from 0 to 10,000.");
      return;
    }
    if (
      starting.some((c) => !Number.isInteger(c.unit_cost) || c.unit_cost < 1)
    ) {
      setError("Give each colour and size a purchased price, like 10.00.");
      return;
    }
    const parsed = GarmentBodySchema.safeParse({
      garment,
      options,
      stock: 0,
      counts: starting,
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setError(
        issue?.path[0] === "garment"
          ? "Give it a name, like Classic tee."
          : issue?.path[0] === "options"
            ? issue.message.startsWith("At most")
              ? issue.message
              : "Tick at least one colour or size."
            : issue?.path.includes("unit_cost")
              ? "Give each colour and size a purchased price, like 10.00."
              : "How many you have must be a number from 0 to 10,000.",
      );
      return;
    }
    save.mutate(parsed.data, {
      onError: (err) => {
        const field = getApiError(err)?.errors?.[0];
        if (field) setError(field.message);
      },
    });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <DialogHeader>
        <DialogTitle className="font-serif text-2xl font-normal">
          {editing ? `Edit ${editing.garment}` : "New items"}
        </DialogTitle>
        <DialogDescription className="text-sm">
          {editing
            ? "Tick any new colours or sizes, and set each item's purchased price and how many you have. A higher count is a new purchase. Spend uses each item's purchased price."
            : "The plain piece you print on, like a t-shirt. Tick every colour and size you keep, then set each item's purchased price and how many you have."}
        </DialogDescription>
      </DialogHeader>

      {!editing && (
        <Labelled
          label="What is it called?"
          hint="Like Classic tee or Heavy hoodie."
        >
          <Input
            value={garment}
            onChange={(e) => {
              setGarment(e.target.value);
              setError(null);
            }}
            placeholder="Classic tee"
            maxLength={60}
            autoFocus
            className="h-10"
          />
        </Labelled>
      )}

      <SizeGuideUpload
        compact
        title="Size guide"
        description="Shoppers see this chart on products printed on this garment. Leave it empty to use the store default. It saves with these items."
        value={chart}
        {...(editing
          ? {
              fallback: storeSizeGuide ?? sizeChart,
              fallbackLabel: storeSizeGuide
                ? "Using the store default"
                : "Using the built-in chart",
            }
          : {})}
        clearLabel="Use store default"
        savedMessage="Chart added"
        clearedMessage="Using the store default"
        onBusyChange={setChartBusy}
        onSave={async (url) => {
          setChartTouched(true);
          setChart(url);
          return url;
        }}
      />

      {lists.data.length === 0 ? (
        <p className="rounded-panel bg-muted px-4 py-3 text-sm text-muted-foreground">
          First add your colours and sizes under Catalog → Attributes, then come
          back here.
        </p>
      ) : (
        lists.data.map((list) => {
          const chosen = picked[list.name] ?? [];
          const all = chosen.length === list.values.length;
          return (
            <fieldset key={list.id} className="space-y-2.5">
              <div className="flex items-baseline justify-between">
                <legend className="text-sm font-medium">
                  {list.name}
                  {chosen.length > 0 && (
                    <span className="ml-2 font-normal text-muted-foreground tabular-nums">
                      {chosen.length} of {list.values.length}
                    </span>
                  )}
                </legend>
                <button
                  type="button"
                  onClick={() => {
                    setPicked((p) => ({
                      ...p,
                      [list.name]: all ? [] : list.values.map((v) => v.value),
                    }));
                    setError(null);
                  }}
                  className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  {all ? "Clear" : "Select all"}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {list.values.map((v) => {
                  const on = chosen.includes(v.value);
                  return (
                    <button
                      key={v.value}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(list.name, v.value)}
                      className={cn(
                        "inline-flex h-9 items-center gap-2 rounded-control border px-3 text-sm transition-[color,background-color,border-color] duration-150",
                        on
                          ? "border-foreground bg-foreground text-background"
                          : "border-border bg-background hover:border-foreground/40",
                      )}
                    >
                      {v.hex ? (
                        <span
                          aria-hidden
                          className="size-3.5 rounded-full ring-1 ring-foreground/20"
                          style={{ backgroundColor: v.hex }}
                        />
                      ) : (
                        on && <CheckIcon aria-hidden className="size-3.5" />
                      )}
                      {v.value}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          );
        })
      )}

      {combos.length > 0 && (
        <fieldset className="space-y-3">
          <legend className="text-sm font-medium">
            Purchased price and stock
          </legend>
          <p className="text-xs text-muted-foreground">
            Each colour and size has its own purchased price and count. The
            price is what one plain piece costs you, not the product&apos;s
            selling price. Leave a count empty for 0.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <Input
              value={priceFill}
              inputMode="decimal"
              onChange={(e) =>
                setPriceFill(e.target.value.replace(/[^\d.,]/g, ""))
              }
              placeholder="Same price for all"
              aria-label="Same purchased price for every colour and size"
              className="h-9 sm:max-w-40"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={fillPrices}
            >
              Use price for all
            </Button>
            <Input
              value={fill}
              inputMode="numeric"
              onChange={(e) =>
                setFill(e.target.value.replace(/\D/g, "").slice(0, 5))
              }
              placeholder="Same count for all"
              aria-label="Same count for every colour and size"
              className="h-9 sm:max-w-40"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={fillCounts}
            >
              Use count for all
            </Button>
          </div>
          <ItemGrid
            options={options}
            combos={combos}
            counts={counts}
            prices={prices}
            swatches={swatches}
            onCount={setCount}
            onPrice={setPrice}
          />
        </fieldset>
      )}

      {combos.length > 0 && (
        <div className="rounded-panel bg-muted/60 px-4 py-3">
          <p className="text-sm">
            {editing ? (
              added > 0 ? (
                <>
                  <strong className="font-medium tabular-nums">{added}</strong>{" "}
                  new colour &amp; size {added === 1 ? "item" : "items"} will be
                  added. The {combos.length - added} already here keep the
                  counts and prices you set.
                </>
              ) : (
                "Nothing new to add: each item's purchased price and count can change."
              )
            ) : (
              <>
                <strong className="font-medium tabular-nums">
                  {combos.length}
                </strong>{" "}
                colour &amp; size {combos.length === 1 ? "item" : "items"} to
                track
              </>
            )}
          </p>
          <p className="mt-1 truncate text-xs text-muted-foreground">
            For example:{" "}
            {combos
              .slice(0, 3)
              .map((c) => [name, ...c].join(", "))
              .join(" · ")}
            {combos.length > 3 && ` · +${combos.length - 3} more`}
          </p>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <DialogFooter className="gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={onDone}
          disabled={save.isPending || chartBusy}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={save.isPending || chartBusy || combos.length === 0}
        >
          {save.isPending ? "Saving…" : editing ? "Save changes" : "Add items"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** One row per colour and size: its purchased price, and its count. */
function ItemGrid({
  options,
  combos,
  counts,
  prices,
  swatches,
  onCount,
  onPrice,
}: {
  options: { name: string; type: "text" | "color"; values: string[] }[];
  combos: string[][];
  counts: Record<string, string>;
  prices: Record<string, string>;
  swatches: Map<string, string>;
  onCount: (key: string, value: string) => void;
  onPrice: (key: string, value: string) => void;
}) {
  return (
    <div className="max-h-72 overflow-auto rounded-panel border border-border">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-background">
          <tr className="border-b border-border text-left">
            {options.map((option) => (
              <th key={option.name} className="px-3 py-2 font-medium">
                {option.name}
              </th>
            ))}
            <th className="px-3 py-2 text-right font-medium">Purchased (€)</th>
            <th className="px-3 py-2 text-right font-medium">How many</th>
          </tr>
        </thead>
        <tbody>
          {combos.map((combo) => {
            const key = combo.join("|");
            const label = combo.join(", ");
            return (
              <tr key={key} className="border-b border-border last:border-0">
                {combo.map((value, i) => (
                  <td key={options[i]?.name ?? value} className="px-3 py-1.5">
                    <span className="inline-flex items-center gap-2">
                      {swatches.get(value) && (
                        <span
                          aria-hidden
                          className="size-3.5 shrink-0 rounded-full ring-1 ring-foreground/15"
                          style={{ backgroundColor: swatches.get(value) }}
                        />
                      )}
                      {value}
                    </span>
                  </td>
                ))}
                <td className="px-3 py-1.5 text-right">
                  <input
                    value={prices[key] ?? ""}
                    inputMode="decimal"
                    onChange={(e) => onPrice(key, e.target.value)}
                    placeholder="10.00"
                    aria-label={`Purchased price of ${label}`}
                    className="h-9 w-20 rounded-field border border-input bg-background px-2 text-right text-sm tabular-nums outline-none focus:border-ring"
                  />
                </td>
                <td className="px-3 py-1.5 text-right">
                  <input
                    value={counts[key] ?? ""}
                    inputMode="numeric"
                    onChange={(e) => onCount(key, e.target.value)}
                    placeholder="0"
                    aria-label={`Stock of ${label}`}
                    className="h-9 w-16 rounded-field border border-input bg-background px-2 text-right text-sm tabular-nums outline-none focus:border-ring"
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** A form field: a label above, the control, and a quiet hint below. */
export function Labelled({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && (
        <span className="block text-xs text-muted-foreground">{hint}</span>
      )}
    </label>
  );
}

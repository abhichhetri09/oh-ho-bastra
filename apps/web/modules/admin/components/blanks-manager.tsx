"use client";

import { useMemo, useState } from "react";
import {
  CaretDownIcon,
  MagnifyingGlassIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import {
  BlankBodySchema,
  type AdminBlank,
  type Attribute,
  type BlankBody,
} from "@repo/types";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { adminDeleteBlank, adminUpdateBlank } from "@/lib/api/client";
import { getApiError } from "@/lib/api/errors";
import { formatPrice, fromCents, toCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useAdminMutation } from "../hooks/use-admin-mutation";
import { adminKeys } from "../keys";
import {
  useAdminAttributes,
  useAdminBlanks,
  useAdminGarments,
} from "../queries";
import { BlanksGuide } from "./blanks-guide";
import { GarmentDialog, Labelled, type GarmentDraft } from "./garment-form";
import { GarmentSizeGuide } from "./garment-size-guide";
import { StoreSizeGuideSettings } from "./store-size-guide-settings";

/** Stock moves every variant on the blank, so all their views refetch. */
const touched = [
  adminKeys.blanks(),
  adminKeys.garments(),
  adminKeys.products(),
  adminKeys.inventory(),
  adminKeys.stats(),
  adminKeys.counts(),
];

/** A garment and its blanks, as the page lists them. */
type Group = {
  key: string;
  garment: string | null;
  blanks: AdminBlank[];
};

/** How the colour and size rows inside each garment are ordered. */
type BlankSort = "size-color" | "color-size" | "size" | "color";

const SORT_ITEMS: { value: BlankSort; label: string }[] = [
  { value: "size-color", label: "Size, then colour" },
  { value: "color-size", label: "Colour, then size" },
  { value: "size", label: "Size" },
  { value: "color", label: "Colour" },
];

/** Clothing sizes, used when a value is not on the option list. */
const SIZE_SCALE = [
  "xxxs",
  "xxs",
  "xs",
  "s",
  "m",
  "l",
  "xl",
  "xxl",
  "2xl",
  "3xl",
  "4xl",
  "5xl",
  "6xl",
];

function isSizeName(name: string) {
  return /^(sizes?)$/i.test(name.trim());
}

function isColourOption(name: string, type: string) {
  return type === "color" || /^(colou?rs?)$/i.test(name.trim());
}

function optionValue(blank: AdminBlank, kind: "size" | "color") {
  const match = blank.options.find((o) =>
    kind === "size" ? isSizeName(o.name) : isColourOption(o.name, o.type),
  );
  return match?.value ?? "";
}

function listOrder(lists: Attribute[] | undefined, kind: "size" | "color") {
  const list = (lists ?? []).find((a) =>
    kind === "size" ? isSizeName(a.name) : isColourOption(a.name, a.type),
  );
  return list?.values.map((v) => v.value);
}

/** Lower comes first. Listed values keep the option-list order. */
function valueRank(
  value: string,
  order: string[] | undefined,
  size: boolean,
): number {
  const key = value.toLowerCase();
  const listed = order?.findIndex((v) => v.toLowerCase() === key) ?? -1;
  if (listed >= 0) return listed;
  if (size) {
    const scale = SIZE_SCALE.indexOf(key.replace(/\s+/g, ""));
    if (scale >= 0) return 1_000 + scale;
    const n = Number(key);
    if (key !== "" && Number.isFinite(n)) return 2_000 + n;
  }
  return 10_000;
}

function compareValues(
  a: string,
  b: string,
  order: string[] | undefined,
  size: boolean,
) {
  const rank = valueRank(a, order, size) - valueRank(b, order, size);
  return rank !== 0 ? rank : a.localeCompare(b);
}

function sortBlanks(
  blanks: AdminBlank[],
  sort: BlankSort,
  lists: Attribute[] | undefined,
) {
  const sizeOrder = listOrder(lists, "size");
  const colourOrder = listOrder(lists, "color");
  const keys: ("size" | "color")[] =
    sort === "color" || sort === "color-size"
      ? ["color", "size"]
      : ["size", "color"];
  return [...blanks].sort((a, b) => {
    for (const key of keys) {
      const cmp = compareValues(
        optionValue(a, key),
        optionValue(b, key),
        key === "size" ? sizeOrder : colourOrder,
        key === "size",
      );
      if (cmp !== 0) return cmp;
    }
    return a.name.localeCompare(b.name);
  });
}

/**
 * The blanks, grouped into their garments: a card per garment with its
 * colours, sizes, price and stock, which opens to its blanks. A blank's
 * name, price and count are edited in place, saved on Enter or when the
 * field loses focus.
 */
export function BlanksManager({
  initialLow = false,
  storeSizeGuide = null,
}: {
  initialLow?: boolean;
  storeSizeGuide?: string | null;
}) {
  const blanks = useAdminBlanks();
  const garments = useAdminGarments();
  const lists = useAdminAttributes();
  const [storeChart, setStoreChart] = useState(storeSizeGuide);
  const [query, setQuery] = useState("");
  const [lowOnly, setLowOnly] = useState(initialLow);
  const [sort, setSort] = useState<BlankSort>("size-color");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [newGarment, setNewGarment] = useState(false);
  const [editingItem, setEditingItem] = useState<AdminBlank | null>(null);
  const [editing, setEditing] = useState<GarmentDraft | null>(null);
  const [deleting, setDeleting] = useState<AdminBlank | null>(null);

  const remove = useAdminMutation({
    mutationFn: async (blank: AdminBlank) => {
      await adminDeleteBlank({
        path: { blankID: blank.id },
        throwOnError: true,
      });
    },
    success: (_, b) => `${b.name} was deleted`,
    failure: "Couldn't delete the blank.",
    invalidate: touched,
    onSuccess: () => setDeleting(null),
  });

  // Colour value → swatch, from the option lists.
  const swatches = useMemo(() => {
    const map = new Map<string, string>();
    for (const list of lists.data ?? [])
      for (const v of list.values) if (v.hex) map.set(v.value, v.hex);
    return map;
  }, [lists.data]);

  const charts = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const g of garments.data ?? [])
      map.set(g.garment.toLowerCase(), g.size_guide_url);
    return map;
  }, [garments.data]);

  const groups = useMemo(() => {
    const map = new Map<string, Group>();
    for (const blank of blanks.data ?? []) {
      const key = blank.garment?.toLowerCase() ?? "";
      const group = map.get(key) ?? {
        key,
        garment: blank.garment,
        blanks: [],
      };
      group.blanks.push(blank);
      map.set(key, group);
    }
    // Garments by name; blanks not in a garment last. Rows inside follow the sort.
    return [...map.values()]
      .map((group) => ({
        ...group,
        blanks: sortBlanks(group.blanks, sort, lists.data),
      }))
      .sort((a, b) =>
        a.garment === null
          ? 1
          : b.garment === null
            ? -1
            : a.garment.localeCompare(b.garment),
      );
  }, [blanks.data, lists.data, sort]);

  const q = query.trim().toLowerCase();
  const matched = q
    ? groups
        .map((g) =>
          g.garment?.toLowerCase().includes(q)
            ? g
            : {
                ...g,
                blanks: g.blanks.filter((b) =>
                  b.name.toLowerCase().includes(q),
                ),
              },
        )
        .filter((g) => g.blanks.length > 0)
    : groups;
  const shown = lowOnly
    ? matched
        .map((g) => ({
          ...g,
          blanks: g.blanks.filter((b) => b.stock < 4),
        }))
        .filter((g) => g.blanks.length > 0)
    : matched;

  const all = blanks.data ?? [];
  const stats = [
    {
      label: "Total pieces",
      value: all.reduce((n, b) => n + b.received, 0),
    },
    {
      label: "Remaining pieces",
      value: all.reduce((n, b) => n + b.stock, 0),
    },
    {
      label: "Out of stock (< 4)",
      value: all.filter((b) => b.stock < 4).length,
      warn: true,
    },
    {
      label: "Total blank spend",
      value: all.reduce((n, b) => n + b.spent, 0),
      money: true,
    },
    {
      label: "Remaining stock value",
      value: all.reduce((n, b) => n + b.stock * (b.unit_cost ?? 0), 0),
      money: true,
    },
  ];

  function toggle(key: string) {
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function edit(group: Group) {
    const picked: Record<string, string[]> = {};
    for (const blank of group.blanks)
      for (const o of blank.options) {
        const values = (picked[o.name] ??= []);
        if (!values.includes(o.value)) values.push(o.value);
      }
    setEditing({
      garment: group.garment!,
      picked,
      existing: group.blanks.map((b) =>
        b.options.map((o) => o.value).join("|"),
      ),
      items: Object.fromEntries(
        group.blanks.map((b) => [
          b.options.map((o) => o.value).join("|"),
          { stock: b.stock, unitCost: b.unit_cost },
        ]),
      ),
    });
  }

  return (
    <div className="space-y-6">
      <BlanksGuide />
      <StoreSizeGuideSettings initial={storeChart} onSaved={setStoreChart} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <MagnifyingGlassIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search, like “tee” or “black”"
            aria-label="Search garments and blanks"
            className="h-10 pl-9"
          />
        </div>
        <Button
          type="button"
          variant={lowOnly ? "default" : "outline"}
          aria-pressed={lowOnly}
          onClick={() => setLowOnly((on) => !on)}
          className="w-full sm:w-auto"
        >
          Under 4
        </Button>
        <Select
          value={sort}
          onValueChange={(value) => value && setSort(value as BlankSort)}
          items={SORT_ITEMS}
        >
          <SelectTrigger
            aria-label="Sort by size and colour"
            className="h-10 w-full sm:w-52"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SORT_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          onClick={() => setNewGarment(true)}
          className="w-full sm:w-auto"
        >
          <PlusIcon data-icon="inline-start" />
          New items
        </Button>
      </div>

      {blanks.isSuccess && all.length > 0 && (
        <dl className="grid overflow-hidden rounded-panel border border-border sm:grid-cols-2 lg:grid-cols-5">
          {stats.map((s, i) => (
            <div
              key={s.label}
              className={cn(
                "space-y-1 px-5 py-4",
                i > 0 && "border-t border-border lg:border-t-0 lg:border-l",
                i === 1 && "sm:border-t-0 sm:border-l lg:border-l",
              )}
            >
              <dt className="eyebrow !text-xs">{s.label}</dt>
              <dd
                className={cn(
                  "font-serif text-3xl tabular-nums",
                  s.warn && s.value > 0 && "text-destructive",
                )}
              >
                {s.money ? formatPrice(s.value) : s.value.toLocaleString()}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {blanks.isPending ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      ) : blanks.isError ? (
        <div className="rounded-panel border border-border py-16 text-center">
          <p className="mb-4 text-sm text-muted-foreground">
            The blanks couldn&apos;t load.
          </p>
          <Button variant="outline" onClick={() => blanks.refetch()}>
            Try again
          </Button>
        </div>
      ) : all.length === 0 ? (
        <div className="rounded-panel border border-dashed border-border px-6 py-16 text-center">
          <p className="font-serif text-2xl">No garments yet.</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            A garment is a plain piece you print on, in the colours and sizes
            you keep. Make one, then add a product&apos;s variants from it in
            one click.
          </p>
          <Button className="mt-6" onClick={() => setNewGarment(true)}>
            <PlusIcon data-icon="inline-start" />
            New items
          </Button>
        </div>
      ) : shown.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">
          Nothing matches &ldquo;{query.trim()}&rdquo;.
        </p>
      ) : (
        <ul className="space-y-3">
          {shown.map((group) => (
            <GarmentCard
              key={group.key}
              group={group}
              swatches={swatches}
              sizeGuideUrl={
                group.garment
                  ? (charts.get(group.garment.toLowerCase()) ?? null)
                  : null
              }
              storeSizeGuide={storeChart}
              // Searching opens every match.
              expanded={q !== "" || open.has(group.key)}
              onToggle={() => toggle(group.key)}
              onEdit={() =>
                group.blanks.some((b) => b.options.length > 0)
                  ? edit(group)
                  : setEditingItem(group.blanks[0]!)
              }
              onDelete={setDeleting}
            />
          ))}
        </ul>
      )}

      <GarmentDialog
        open={newGarment || editing !== null}
        editing={editing}
        storeSizeGuide={storeChart}
        sizeGuideUrl={
          editing ? (charts.get(editing.garment.toLowerCase()) ?? null) : null
        }
        onClose={() => {
          setNewGarment(false);
          setEditing(null);
        }}
      />
      <NewBlankDialog item={editingItem} onClose={() => setEditingItem(null)} />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={deleting ? `Delete ${deleting.name}?` : "Delete this item?"}
        description={
          deleting &&
          (deleting.variant_count > 0
            ? `${deleting.variant_count} product ${deleting.variant_count === 1 ? "option prints" : "options print"} on it. ${deleting.variant_count === 1 ? "It keeps" : "They each keep"} the current count of ${deleting.stock}, but won't share stock any more.`
            : "No products use it, so nothing else changes.")
        }
        confirmLabel="Delete"
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </div>
  );
}

/** "€10.00", or "€8.00–€12.00" when purchase costs differ, or "No cost". */
function costRange(blanks: AdminBlank[]) {
  const costs = blanks.flatMap((b) =>
    b.unit_cost === null ? [] : [b.unit_cost],
  );
  if (costs.length === 0) return "No cost";
  const low = Math.min(...costs);
  const high = Math.max(...costs);
  return low === high
    ? formatPrice(low)
    : `${formatPrice(low)}–${formatPrice(high)}`;
}

function shelfValue(blank: AdminBlank) {
  return blank.unit_cost === null ? null : blank.stock * blank.unit_cost;
}

/**
 * A garment's summary row (its colours as swatches, its other values, its
 * price and stock) that opens to its blanks.
 */
function GarmentCard({
  group,
  swatches,
  sizeGuideUrl,
  storeSizeGuide,
  expanded,
  onToggle,
  onEdit,
  onDelete,
}: {
  group: Group;
  swatches: Map<string, string>;
  sizeGuideUrl: string | null;
  storeSizeGuide: string | null;
  expanded: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: (blank: AdminBlank) => void;
}) {
  const { blanks } = group;
  // Option list name → its values across the blanks, in first-seen order.
  const values = new Map<string, { type: string; values: string[] }>();
  for (const blank of blanks)
    for (const o of blank.options) {
      const entry = values.get(o.name) ?? { type: o.type, values: [] };
      if (!entry.values.includes(o.value)) entry.values.push(o.value);
      values.set(o.name, entry);
    }
  const remaining = blanks.reduce((n, b) => n + b.stock, 0);
  const total = blanks.reduce((n, b) => n + b.received, 0);
  const spent = blanks.reduce((n, b) => n + b.spent, 0);
  const shelf = blanks.reduce((n, b) => n + (shelfValue(b) ?? 0), 0);
  const out = blanks.filter((b) => b.stock < 4).length;
  const variants = blanks.reduce((n, b) => n + b.variant_count, 0);
  const hasOptions = values.size > 0;
  const columns = [...values.keys()];
  const panel = `garment-${group.key || "none"}`;

  return (
    <li className="overflow-hidden rounded-panel border border-border bg-card transition-shadow duration-300 hover:shadow-[0_8px_24px_-12px_oklch(0_0_0/0.18)]">
      <div className="flex items-center gap-2 pr-3">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-controls={panel}
          className="flex min-w-0 flex-1 flex-col gap-3 px-5 py-4 text-left outline-none focus-visible:bg-muted sm:flex-row sm:items-center sm:gap-6"
        >
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2">
              <CaretDownIcon
                aria-hidden
                className={cn(
                  "size-4 shrink-0 text-muted-foreground transition-transform duration-300",
                  !expanded && "-rotate-90",
                )}
              />
              <h3 className="truncate font-serif text-xl">
                {group.garment ?? "Not in a garment"}
              </h3>
            </div>
            {hasOptions && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pl-6 text-sm text-muted-foreground">
                {[...values].map(([name, entry]) => (
                  <span key={name} className="flex items-center gap-1.5">
                    {entry.type === "color" ? (
                      <span
                        className="flex -space-x-1"
                        title={entry.values.join(", ")}
                      >
                        {entry.values.slice(0, 8).map((v) => (
                          <span
                            key={v}
                            className="size-5 rounded-full ring-2 ring-card"
                            style={{
                              backgroundColor:
                                swatches.get(v) ?? "var(--muted)",
                            }}
                          />
                        ))}
                        <span className="sr-only">
                          {entry.values.join(", ")}
                        </span>
                      </span>
                    ) : (
                      <span>{entry.values.join(" · ")}</span>
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>

          <dl className="flex shrink-0 flex-wrap gap-x-6 gap-y-2 pl-6 text-sm sm:pl-0">
            <div>
              <dt className="eyebrow !text-xs">Purchased</dt>
              <dd className="tabular-nums">{costRange(blanks)}</dd>
            </div>
            <div>
              <dt className="eyebrow !text-xs">Total purchased</dt>
              <dd className="tabular-nums">{total}</dd>
            </div>
            <div>
              <dt className="eyebrow !text-xs">Spent</dt>
              <dd className="tabular-nums">{formatPrice(spent)}</dd>
            </div>
            <div>
              <dt className="eyebrow !text-xs">Remaining</dt>
              <dd className="tabular-nums">
                {remaining}
                {out > 0 && (
                  <span className="ml-2 rounded-control bg-destructive/10 px-1.5 py-0.5 text-xs text-destructive">
                    {out} under 4
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt className="eyebrow !text-xs">Shelf value</dt>
              <dd className="tabular-nums">{formatPrice(shelf)}</dd>
            </div>
            <div className="hidden md:block">
              <dt className="eyebrow !text-xs">Used in products</dt>
              <dd className="tabular-nums">{variants}</dd>
            </div>
          </dl>
        </button>
        {group.garment && (hasOptions || blanks.length === 1) && (
          <Button
            variant="outline"
            size="sm"
            onClick={onEdit}
            aria-label={`Edit ${group.garment}`}
            title={
              hasOptions
                ? "Add colours and sizes, or change each item's purchased price and count"
                : "Change its name, purchased price or count"
            }
          >
            <PencilSimpleIcon data-icon="inline-start" />
            Edit
          </Button>
        )}
      </div>

      {expanded && (
        <div id={panel}>
          {group.garment && (
            <GarmentSizeGuide
              garment={group.garment}
              value={sizeGuideUrl}
              storeDefault={storeSizeGuide}
            />
          )}
          <div className="overflow-x-auto border-t border-border">
            <Table className="min-w-[56rem]">
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  {columns.map((c, i) => (
                    <TableHead
                      key={c}
                      className={cn("text-xs", i === 0 && "pl-5")}
                    >
                      {c}
                    </TableHead>
                  ))}
                  <TableHead
                    className={cn("text-xs", columns.length === 0 && "pl-5")}
                  >
                    Label
                  </TableHead>
                  <TableHead className="text-right text-xs">
                    Purchased
                  </TableHead>
                  <TableHead className="text-right text-xs">
                    Used in products
                  </TableHead>
                  <TableHead className="text-right text-xs">
                    Total purchased(pcs)
                  </TableHead>
                  <TableHead className="text-right text-xs">
                    Total spent(€)
                  </TableHead>
                  <TableHead className="text-right text-xs">
                    Remaining
                  </TableHead>
                  <TableHead className="text-right text-xs">
                    Shelf value
                  </TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {blanks.map((blank) => (
                  <BlankRow
                    key={blank.id}
                    blank={blank}
                    columns={columns}
                    swatches={swatches}
                    onDelete={() => onDelete(blank)}
                  />
                ))}
              </TableBody>
            </Table>
            <p className="border-t border-border px-5 py-2.5 text-sm text-muted-foreground">
              Click a label, purchased price or count to change it. Press Enter
              to save, or Esc to undo. Spend is the purchased price of each item
              times the pieces purchased.
            </p>
          </div>
        </div>
      )}
    </li>
  );
}

/** One blank: its option values, then its name, price and stock in place. */
function BlankRow({
  blank,
  columns,
  swatches,
  onDelete,
}: {
  blank: AdminBlank;
  columns: string[];
  swatches: Map<string, string>;
  onDelete: () => void;
}) {
  const [name, setName] = useState<string | null>(null);
  const [price, setPrice] = useState<string | null>(null);
  const [stock, setStock] = useState<string | null>(null);

  const save = useAdminMutation({
    mutationFn: async (body: BlankBody) => {
      await adminUpdateBlank({
        path: { blankID: blank.id },
        body,
        throwOnError: true,
      });
    },
    success: "Blank saved",
    failure: "Couldn't save the blank.",
    invalidate: touched,
    onSuccess: reset,
  });

  function reset() {
    setName(null);
    setPrice(null);
    setStock(null);
  }

  function commit() {
    if (name === null && price === null && stock === null) return;
    const cents =
      price === null ? blank.unit_cost : toCents(price.replace(",", "."));
    const parsed = BlankBodySchema.safeParse({
      name: name ?? blank.name,
      stock: stock === null ? blank.stock : Number(stock || NaN),
      unit_cost: cents || null,
      // Kept as they are: an edit leaves it in its garment.
      garment: blank.garment,
      options: blank.options,
    });
    if (
      !parsed.success ||
      (price !== null && !cents) ||
      (parsed.data.name === blank.name &&
        parsed.data.stock === blank.stock &&
        parsed.data.unit_cost === blank.unit_cost)
    ) {
      reset();
      return;
    }
    save.mutate(parsed.data);
  }

  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
    } else if (e.key === "Escape") reset();
  };

  const cell =
    "h-8 rounded-field border border-transparent bg-transparent px-2 text-sm outline-none transition-colors hover:border-input focus:border-ring focus:bg-background disabled:opacity-60";

  return (
    <TableRow className="group">
      {columns.map((c, i) => {
        const value = blank.options.find((o) => o.name === c)?.value;
        const hex = value ? swatches.get(value) : undefined;
        return (
          <TableCell key={c} className={cn("text-sm", i === 0 && "pl-5")}>
            {value ? (
              <span className="inline-flex items-center gap-2">
                {hex && (
                  <span
                    aria-hidden
                    className="size-3.5 rounded-full ring-1 ring-foreground/15"
                    style={{ backgroundColor: hex }}
                  />
                )}
                {value}
              </span>
            ) : (
              <span className="text-muted-foreground">Not set</span>
            )}
          </TableCell>
        );
      })}
      <TableCell className={cn(columns.length === 0 && "pl-3")}>
        <input
          value={name ?? blank.name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commit}
          onKeyDown={keys}
          maxLength={80}
          disabled={save.isPending}
          aria-label={`Name of ${blank.name}`}
          className={cn(
            cell,
            "w-full min-w-40 text-muted-foreground focus:text-foreground",
          )}
        />
      </TableCell>
      <TableCell className="text-right">
        <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
          €
          <input
            value={
              price ??
              (blank.unit_cost === null ? "" : fromCents(blank.unit_cost))
            }
            inputMode="decimal"
            placeholder="0.00"
            onChange={(e) => setPrice(e.target.value.replace(/[^\d.,]/g, ""))}
            onBlur={commit}
            onKeyDown={keys}
            disabled={save.isPending}
            aria-label={`Purchased price of ${blank.name}`}
            className={cn(cell, "w-20 text-right text-foreground tabular-nums")}
          />
        </span>
      </TableCell>
      <TableCell className="text-right text-sm text-muted-foreground tabular-nums">
        {blank.variant_count}
      </TableCell>
      <TableCell className="text-right text-sm tabular-nums">
        {blank.received}
      </TableCell>
      <TableCell className="text-right text-sm tabular-nums">
        {formatPrice(blank.spent)}
      </TableCell>
      <TableCell className="text-right">
        <input
          value={stock ?? String(blank.stock)}
          inputMode="numeric"
          onChange={(e) =>
            setStock(e.target.value.replace(/\D/g, "").slice(0, 5))
          }
          onBlur={commit}
          onKeyDown={keys}
          disabled={save.isPending}
          aria-label={`Stock of ${blank.name}`}
          className={cn(
            cell,
            "w-20 text-right tabular-nums",
            blank.stock < 4 && stock === null && "text-destructive",
          )}
        />
      </TableCell>
      <TableCell className="text-right text-sm tabular-nums">
        {shelfValue(blank) === null ? "—" : formatPrice(shelfValue(blank)!)}
      </TableCell>
      <TableCell className="pr-3">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onDelete}
          aria-label={`Delete ${blank.name}`}
          className="text-muted-foreground hover:text-destructive"
        >
          <TrashIcon />
        </Button>
      </TableCell>
    </TableRow>
  );
}

/** Edits a one-version item already on the page: its name, price and count. */
function NewBlankDialog({
  item,
  onClose,
}: {
  item: AdminBlank | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={item !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="p-6 sm:max-w-md">
        {item && <NewBlankForm key={item.id} item={item} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function NewBlankForm({
  item,
  onDone,
}: {
  item: AdminBlank;
  onDone: () => void;
}) {
  const [name, setName] = useState(item.name);
  const [price, setPrice] = useState(
    item.unit_cost ? fromCents(item.unit_cost) : "",
  );
  const [stock, setStock] = useState(String(item.stock));
  const [error, setError] = useState<string | null>(null);

  const create = useAdminMutation({
    mutationFn: async (body: BlankBody) => {
      await adminUpdateBlank({
        path: { blankID: item.id },
        body,
        throwOnError: true,
      });
    },
    success: (_, b) => `${b.name} saved`,
    failure: "Couldn't save the item.",
    quietOnFieldErrors: true,
    invalidate: touched,
    onSuccess: onDone,
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim() === "") {
      setError("Give it a name, like Tote bag.");
      return;
    }
    const cents = toCents(price.replace(",", "."));
    if (!cents) {
      setError("Give the purchased price, like 10.00.");
      return;
    }
    const parsed = BlankBodySchema.safeParse({
      name,
      stock: stock.trim() === "" ? 0 : Number(stock),
      unit_cost: cents,
      // A garment named after the item follows its new name.
      garment:
        item.garment?.toLowerCase() === item.name.toLowerCase()
          ? name.trim().slice(0, 60)
          : item.garment,
      options: item.options,
    });
    if (!parsed.success) {
      setError("How many you have must be a number from 0 to 10,000.");
      return;
    }
    setError(null);
    create.mutate(parsed.data, {
      onError: (err) => {
        const field = getApiError(err)?.errors?.[0];
        if (field) setError(field.message);
      },
    });
  }

  const clear = () => setError(null);

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <DialogHeader>
        <DialogTitle className="font-serif text-2xl font-normal">
          Edit {item.name}
        </DialogTitle>
        <DialogDescription className="text-sm">
          Change its name, purchased price or how many you have. The purchased
          price is what one piece costs you, not the product price.
        </DialogDescription>
      </DialogHeader>

      <Labelled label="Name">
        <Input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            clear();
          }}
          placeholder="Tote bag, Natural"
          maxLength={80}
          autoFocus
          className="h-10"
        />
      </Labelled>
      <div className="grid grid-cols-2 gap-4">
        <Labelled label="Purchased price (€)">
          <Input
            value={price}
            inputMode="decimal"
            onChange={(e) => {
              setPrice(e.target.value.replace(/[^\d.,]/g, ""));
              clear();
            }}
            placeholder="10.00"
            className="h-10"
          />
        </Labelled>
        <Labelled label="How many you have">
          <Input
            value={stock}
            inputMode="numeric"
            onChange={(e) => {
              setStock(e.target.value.replace(/\D/g, "").slice(0, 5));
              clear();
            }}
            placeholder="0"
            className="h-10"
          />
        </Labelled>
      </div>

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
          disabled={create.isPending}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? "Saving…" : "Save changes"}
        </Button>
      </DialogFooter>
    </form>
  );
}

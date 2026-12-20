"use client";

import { useMemo, useState } from "react";
import {
  CaretDownIcon,
  MagnifyingGlassIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { BlankBodySchema, type AdminBlank, type BlankBody } from "@repo/types";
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
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  adminCreateBlank,
  adminDeleteBlank,
  adminUpdateBlank,
} from "@/lib/api/client";
import { getApiError } from "@/lib/api/errors";
import { formatPrice, fromCents, toCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useAdminMutation } from "../hooks/use-admin-mutation";
import { adminKeys } from "../keys";
import { useAdminAttributes, useAdminBlanks } from "../queries";
import { BlanksGuide } from "./blanks-guide";
import { GarmentDialog, Labelled, type GarmentDraft } from "./garment-form";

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

/**
 * The blanks, grouped into their garments: a card per garment with its
 * colours, sizes, price and stock, which opens to its blanks. A blank's
 * name, price and count are edited in place, saved on Enter or when the
 * field loses focus.
 */
export function BlanksManager() {
  const blanks = useAdminBlanks();
  const lists = useAdminAttributes();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [newGarment, setNewGarment] = useState(false);
  const [newBlank, setNewBlank] = useState(false);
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
    // By name; blanks not in a garment last.
    return [...map.values()].sort((a, b) =>
      a.garment === null
        ? 1
        : b.garment === null
          ? -1
          : a.garment.localeCompare(b.garment),
    );
  }, [blanks.data]);

  const q = query.trim().toLowerCase();
  const shown = q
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

  const all = blanks.data ?? [];
  const stats = [
    { label: "Garments", value: groups.filter((g) => g.garment).length },
    { label: "Colour & size items", value: all.length },
    {
      label: "Pieces on the shelf",
      value: all.reduce((n, b) => n + b.stock, 0),
    },
    {
      label: "Sold out",
      value: all.filter((b) => b.stock === 0).length,
      warn: true,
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
      price: group.blanks.find((b) => b.price !== null)?.price ?? null,
      existing: group.blanks.map((b) =>
        b.options.map((o) => o.value).join("|"),
      ),
    });
  }

  return (
    <div className="space-y-6">
      <BlanksGuide />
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
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => setNewBlank(true)}
            className="flex-1 sm:flex-none"
          >
            <PlusIcon data-icon="inline-start" />
            New single item
          </Button>
          <Button
            onClick={() => setNewGarment(true)}
            className="flex-1 sm:flex-none"
          >
            <PlusIcon data-icon="inline-start" />
            New garment
          </Button>
        </div>
      </div>

      {blanks.isSuccess && all.length > 0 && (
        <dl className="grid grid-cols-2 overflow-hidden rounded-panel border border-border sm:grid-cols-4">
          {stats.map((s, i) => (
            <div
              key={s.label}
              className={cn(
                "space-y-1 px-5 py-4",
                i % 2 === 1 && "border-l border-border",
                i >= 2 && "border-t border-border sm:border-t-0",
                i === 2 && "sm:border-l",
              )}
            >
              <dt className="eyebrow">{s.label}</dt>
              <dd
                className={cn(
                  "font-serif text-3xl tabular-nums",
                  s.warn && s.value > 0 && "text-destructive",
                )}
              >
                {s.value.toLocaleString()}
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
            New garment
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
        onClose={() => {
          setNewGarment(false);
          setEditing(null);
        }}
      />
      <NewBlankDialog
        open={newBlank || editingItem !== null}
        item={editingItem}
        onClose={() => {
          setNewBlank(false);
          setEditingItem(null);
        }}
      />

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

/** "€20.00", or "€18.00–€25.00" when its blanks differ, or "No price". */
function priceRange(blanks: AdminBlank[]) {
  const prices = blanks.flatMap((b) => (b.price === null ? [] : [b.price]));
  if (prices.length === 0) return "No price";
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  return low === high
    ? formatPrice(low)
    : `${formatPrice(low)}–${formatPrice(high)}`;
}

/**
 * A garment's summary row (its colours as swatches, its other values, its
 * price and stock) that opens to its blanks.
 */
function GarmentCard({
  group,
  swatches,
  expanded,
  onToggle,
  onEdit,
  onDelete,
}: {
  group: Group;
  swatches: Map<string, string>;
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
  const stock = blanks.reduce((n, b) => n + b.stock, 0);
  const out = blanks.filter((b) => b.stock === 0).length;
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
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pl-6 text-xs text-muted-foreground">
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
                            className="size-4 rounded-full ring-2 ring-card"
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

          <dl className="flex shrink-0 gap-6 pl-6 text-sm sm:pl-0">
            <div>
              <dt className="eyebrow">Price</dt>
              <dd className="tabular-nums">{priceRange(blanks)}</dd>
            </div>
            <div>
              <dt className="eyebrow">Items</dt>
              <dd className="tabular-nums">{blanks.length}</dd>
            </div>
            <div>
              <dt className="eyebrow">Stock</dt>
              <dd className="tabular-nums">
                {stock}
                {out > 0 && (
                  <span className="ml-2 rounded-control bg-destructive/10 px-1.5 py-0.5 text-[0.6875rem] text-destructive">
                    {out} sold out
                  </span>
                )}
              </dd>
            </div>
            <div className="hidden md:block">
              <dt className="eyebrow">Used in products</dt>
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
                ? "Add colours and sizes, or change its price"
                : "Change its name, price or count"
            }
          >
            <PencilSimpleIcon data-icon="inline-start" />
            Edit
          </Button>
        )}
      </div>

      {expanded && (
        <div id={panel} className="overflow-x-auto border-t border-border">
          <Table className="min-w-[40rem]">
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                {columns.map((c, i) => (
                  <TableHead key={c} className={cn(i === 0 && "pl-5")}>
                    {c}
                  </TableHead>
                ))}
                <TableHead className={cn(columns.length === 0 && "pl-5")}>
                  Label
                </TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead className="text-right">Used in products</TableHead>
                <TableHead className="text-right">In stock</TableHead>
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
          <p className="border-t border-border px-5 py-2.5 text-xs text-muted-foreground">
            Click a label, price or count to change it. Press Enter to save, or
            Esc to undo.
          </p>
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
      price === null ? blank.price : toCents(price.replace(",", "."));
    const parsed = BlankBodySchema.safeParse({
      name: name ?? blank.name,
      stock: stock === null ? blank.stock : Number(stock || NaN),
      price: cents || null,
      // Kept as they are: an edit leaves it in its garment.
      garment: blank.garment,
      options: blank.options,
    });
    if (
      !parsed.success ||
      (price !== null && !cents) ||
      (parsed.data.name === blank.name &&
        parsed.data.stock === blank.stock &&
        parsed.data.price === blank.price)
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
    "h-8 rounded-field border border-transparent bg-transparent px-2 text-[0.8125rem] outline-none transition-colors hover:border-input focus:border-ring focus:bg-background disabled:opacity-60";

  return (
    <TableRow className="group">
      {columns.map((c, i) => {
        const value = blank.options.find((o) => o.name === c)?.value;
        const hex = value ? swatches.get(value) : undefined;
        return (
          <TableCell
            key={c}
            className={cn("text-[0.8125rem]", i === 0 && "pl-5")}
          >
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
        <span className="inline-flex items-center gap-1 text-[0.8125rem] text-muted-foreground">
          €
          <input
            value={
              price ?? (blank.price === null ? "" : fromCents(blank.price))
            }
            inputMode="decimal"
            placeholder="0.00"
            onChange={(e) => setPrice(e.target.value.replace(/[^\d.,]/g, ""))}
            onBlur={commit}
            onKeyDown={keys}
            disabled={save.isPending}
            aria-label={`Price of ${blank.name}`}
            className={cn(cell, "w-20 text-right text-foreground tabular-nums")}
          />
        </span>
      </TableCell>
      <TableCell className="text-right text-[0.8125rem] text-muted-foreground tabular-nums">
        {blank.variant_count}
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
            blank.stock === 0 && stock === null && "text-destructive",
          )}
        />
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

/**
 * Adds one blank on its own: a name, its usual price and a count. It
 * becomes a garment of its own, named after it (the API sets that). New
 * colours and sizes of a garment are added by editing the garment.
 */
function NewBlankDialog({
  open,
  item,
  onClose,
}: {
  open: boolean;
  /** A single item to edit instead of a new one. */
  item?: AdminBlank | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="p-6 sm:max-w-md">
        {open && (
          <NewBlankForm
            key={item?.id ?? "new"}
            item={item ?? null}
            onDone={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function NewBlankForm({
  item,
  onDone,
}: {
  item: AdminBlank | null;
  onDone: () => void;
}) {
  const [name, setName] = useState(item?.name ?? "");
  const [price, setPrice] = useState(item?.price ? fromCents(item.price) : "");
  const [stock, setStock] = useState(item ? String(item.stock) : "");
  const [error, setError] = useState<string | null>(null);

  const create = useAdminMutation({
    mutationFn: async (body: BlankBody) => {
      if (item)
        await adminUpdateBlank({
          path: { blankID: item.id },
          body,
          throwOnError: true,
        });
      else await adminCreateBlank({ body, throwOnError: true });
    },
    success: (_, b) => (item ? `${b.name} saved` : `${b.name} added`),
    failure: item ? "Couldn't save the item." : "Couldn't add the item.",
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
      setError("Give a price, like 25.00.");
      return;
    }
    const parsed = BlankBodySchema.safeParse({
      name,
      stock: stock.trim() === "" ? 0 : Number(stock),
      price: cents,
      // Editing: a garment named after the item follows its new name.
      ...(item && {
        garment:
          item.garment?.toLowerCase() === item.name.toLowerCase()
            ? name.trim().slice(0, 60)
            : item.garment,
        options: item.options,
      }),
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
          {item ? `Edit ${item.name}` : "New single item"}
        </DialogTitle>
        <DialogDescription className="text-sm">
          {item ? (
            "Change its name, price or how many you have."
          ) : (
            <>
              For something that comes in just one version, like a tote bag. If
              it comes in several colours or sizes, use{" "}
              <strong className="font-medium text-foreground">
                New garment
              </strong>{" "}
              instead: it makes them all at once.
            </>
          )}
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
        <Labelled label="Selling price (€)">
          <Input
            value={price}
            inputMode="decimal"
            onChange={(e) => {
              setPrice(e.target.value.replace(/[^\d.,]/g, ""));
              clear();
            }}
            placeholder="25.00"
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
          {create.isPending ? "Saving…" : item ? "Save changes" : "Add item"}
        </Button>
      </DialogFooter>
    </form>
  );
}

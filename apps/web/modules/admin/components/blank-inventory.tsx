"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CaretDownIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import type { AdminBlank } from "@repo/types";
import { Button } from "@/components/ui/button";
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
import { formatPrice } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useAdminAttributes, useAdminBlanks } from "../queries";

const LOW = 4;

type Sort = "stock" | "sold" | "name";

function isSizeName(name: string) {
  return /^(sizes?)$/i.test(name.trim());
}

function isColourOption(name: string, type: string) {
  return type === "color" || /^(colou?rs?)$/i.test(name.trim());
}

function optionValue(blank: AdminBlank, kind: "size" | "color") {
  return (
    blank.options.find((o) =>
      kind === "size" ? isSizeName(o.name) : isColourOption(o.name, o.type),
    )?.value ?? "—"
  );
}

function shelfValue(blank: AdminBlank) {
  return blank.unit_cost === null ? null : blank.stock * blank.unit_cost;
}

/**
 * Blank stock for the shop: pieces in stock, pieces sold, and what is left
 * on the shelf, one row per colour and size.
 */
export function BlankInventory() {
  const blanks = useAdminBlanks();
  const lists = useAdminAttributes();
  const [query, setQuery] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [sort, setSort] = useState<Sort>("stock");
  const [open, setOpen] = useState<Set<string>>(new Set());

  const swatches = useMemo(() => {
    const map = new Map<string, string>();
    for (const list of lists.data ?? [])
      for (const v of list.values) if (v.hex) map.set(v.value, v.hex);
    return map;
  }, [lists.data]);

  const all = blanks.data ?? [];
  const q = query.trim().toLowerCase();
  const shown = all
    .filter((b) => !lowOnly || b.stock < LOW)
    .filter(
      (b) =>
        !q ||
        b.name.toLowerCase().includes(q) ||
        (b.garment?.toLowerCase().includes(q) ?? false) ||
        b.options.some((o) => o.value.toLowerCase().includes(q)),
    )
    .slice()
    .sort((a, b) => {
      if (sort === "sold") return b.sold - a.sold || a.stock - b.stock;
      if (sort === "name")
        return (a.garment ?? a.name).localeCompare(b.garment ?? b.name);
      return a.stock - b.stock || b.sold - a.sold;
    });

  const groups = useMemo(() => {
    const map = new Map<string, AdminBlank[]>();
    for (const blank of shown) {
      const key = blank.garment?.toLowerCase() ?? blank.id;
      const list = map.get(key) ?? [];
      list.push(blank);
      map.set(key, list);
    }
    return [...map.entries()].map(([key, rows]) => ({
      key,
      garment: rows[0]?.garment ?? rows[0]?.name ?? "Blank",
      rows,
    }));
  }, [shown]);

  const inStock = all.reduce((n, b) => n + b.stock, 0);
  const sold = all.reduce((n, b) => n + b.sold, 0);
  const received = all.reduce((n, b) => n + b.received, 0);
  const low = all.filter((b) => b.stock < LOW).length;
  const shelf = all.reduce((n, b) => n + (shelfValue(b) ?? 0), 0);
  const spent = all.reduce((n, b) => n + b.spent, 0);

  function toggle(key: string) {
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  if (blanks.isPending) return <Skeleton className="h-72" />;
  if (blanks.isError) {
    return (
      <div className="rounded-panel border border-border px-5 py-12 text-center">
        <p className="mb-4 text-sm text-muted-foreground">
          The blank stock couldn&apos;t load.
        </p>
        <Button variant="outline" onClick={() => blanks.refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  const stats = [
    { label: "In stock", value: inStock.toLocaleString() },
    { label: "Sold", value: sold.toLocaleString() },
    { label: "Received", value: received.toLocaleString() },
    {
      label: "Under 4",
      value: low.toLocaleString(),
      warn: low > 0,
    },
    { label: "Shelf value", value: formatPrice(shelf) },
    { label: "Spent", value: formatPrice(spent) },
  ];

  return (
    <div className="space-y-5">
      <dl className="grid overflow-hidden rounded-panel border border-border sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {stats.map((s, i) => (
          <div
            key={s.label}
            className={cn(
              "space-y-1 px-5 py-4",
              i > 0 && "border-t border-border",
              i % 2 === 1 && "sm:border-l sm:border-t-0",
              i >= 2 && "sm:border-t",
              i % 3 !== 0 && "lg:border-l",
              i % 3 === 0 && "lg:border-l-0",
              i >= 3 ? "lg:border-t" : "lg:border-t-0",
              i > 0 && "xl:border-t-0 xl:border-l",
            )}
          >
            <dt className="eyebrow !text-xs">{s.label}</dt>
            <dd
              className={cn(
                "font-serif text-3xl tabular-nums",
                s.warn && "text-destructive",
              )}
            >
              {s.value}
            </dd>
          </div>
        ))}
      </dl>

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
            aria-label="Search blank stock"
            className="h-10 pl-9"
          />
        </div>
        <Button
          type="button"
          variant={lowOnly ? "default" : "outline"}
          aria-pressed={lowOnly}
          onClick={() => setLowOnly((on) => !on)}
        >
          Under 4
        </Button>
        <div className="flex gap-1" role="group" aria-label="Sort blank stock">
          {(
            [
              ["stock", "Lowest stock"],
              ["sold", "Most sold"],
              ["name", "Garment"],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              type="button"
              size="sm"
              variant={sort === value ? "default" : "outline"}
              aria-pressed={sort === value}
              onClick={() => setSort(value)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="rounded-panel border border-border px-5 py-12 text-center">
          <p className="font-serif text-2xl">
            {all.length === 0 ? "No blanks yet." : "No blanks match."}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            {all.length === 0
              ? "Add the plain pieces you print on, then their stock shows here."
              : "Try another search, or show every count."}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => {
            const stock = group.rows.reduce((n, b) => n + b.stock, 0);
            const groupSold = group.rows.reduce((n, b) => n + b.sold, 0);
            const groupLow = group.rows.filter((b) => b.stock < LOW).length;
            // Searching opens every match, like the Blanks page.
            const expanded = q !== "" || open.has(group.key);
            const panel = `blank-stock-${group.key || "none"}`;
            return (
              <section
                key={group.key}
                className="overflow-hidden rounded-panel border border-border bg-card transition-shadow duration-300 hover:shadow-[0_8px_24px_-12px_oklch(0_0_0/0.18)]"
              >
                <button
                  type="button"
                  onClick={() => toggle(group.key)}
                  aria-expanded={expanded}
                  aria-controls={panel}
                  className="flex w-full flex-col gap-3 px-5 py-4 text-left outline-none focus-visible:bg-muted sm:flex-row sm:items-center sm:gap-6"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <CaretDownIcon
                      aria-hidden
                      className={cn(
                        "size-4 shrink-0 text-muted-foreground transition-transform duration-300",
                        !expanded && "-rotate-90",
                      )}
                    />
                    <h2 className="truncate font-serif text-xl">
                      {group.garment}
                    </h2>
                  </div>
                  <dl className="flex shrink-0 flex-wrap gap-x-6 gap-y-2 pl-6 text-sm sm:pl-0">
                    <div>
                      <dt className="eyebrow !text-xs">In stock</dt>
                      <dd className="tabular-nums">
                        {stock}
                        {groupLow > 0 && (
                          <span className="ml-2 rounded-control bg-destructive/10 px-1.5 py-0.5 text-xs text-destructive">
                            {groupLow} under 4
                          </span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="eyebrow !text-xs">Sold</dt>
                      <dd className="tabular-nums">{groupSold}</dd>
                    </div>
                  </dl>
                </button>
                {expanded && (
                  <div
                    id={panel}
                    className="overflow-x-auto border-t border-border"
                  >
                    <Table className="min-w-[52rem]">
                      <TableHeader>
                        <TableRow className="bg-muted/40 hover:bg-muted/40">
                          <TableHead className="pl-5 text-xs">Colour</TableHead>
                          <TableHead className="text-xs">Size</TableHead>
                          <TableHead className="text-right text-xs">
                            In stock
                          </TableHead>
                          <TableHead className="text-right text-xs">
                            Sold
                          </TableHead>
                          <TableHead className="text-right text-xs">
                            Received
                          </TableHead>
                          <TableHead className="text-right text-xs">
                            Purchased
                          </TableHead>
                          <TableHead className="text-right text-xs">
                            Spent(€)
                          </TableHead>
                          <TableHead className="text-right text-xs">
                            Shelf value(€)
                          </TableHead>
                          <TableHead className="pr-5 text-right text-xs">
                            Prints
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {group.rows.map((blank) => {
                          const colour = optionValue(blank, "color");
                          const hex =
                            blank.options.find((o) =>
                              isColourOption(o.name, o.type),
                            )?.hex ?? swatches.get(colour);
                          const value = shelfValue(blank);
                          return (
                            <TableRow key={blank.id}>
                              <TableCell className="pl-5">
                                <span className="inline-flex items-center gap-2 text-sm">
                                  {hex && (
                                    <span
                                      aria-hidden
                                      className="size-3.5 rounded-full ring-1 ring-foreground/20"
                                      style={{ backgroundColor: hex }}
                                    />
                                  )}
                                  {colour}
                                </span>
                              </TableCell>
                              <TableCell className="text-sm">
                                {optionValue(blank, "size")}
                              </TableCell>
                              <TableCell
                                className={cn(
                                  "text-right text-sm tabular-nums",
                                  blank.stock < LOW && "text-destructive",
                                )}
                              >
                                {blank.stock}
                              </TableCell>
                              <TableCell className="text-right text-sm tabular-nums">
                                {blank.sold}
                              </TableCell>
                              <TableCell className="text-right text-sm tabular-nums">
                                {blank.received}
                              </TableCell>
                              <TableCell className="text-right text-sm tabular-nums">
                                {blank.unit_cost === null
                                  ? "—"
                                  : formatPrice(blank.unit_cost)}
                              </TableCell>
                              <TableCell className="text-right text-sm tabular-nums">
                                {formatPrice(blank.spent)}
                              </TableCell>
                              <TableCell className="text-right text-sm tabular-nums">
                                {value === null ? "—" : formatPrice(value)}
                              </TableCell>
                              <TableCell className="pr-5 text-right text-sm tabular-nums">
                                {blank.variant_count}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      <p className="text-sm text-muted-foreground">
        Sold counts paid orders, after refunds that put stock back. Change a
        count on{" "}
        <Link href="/admin/blanks" className="underline underline-offset-4">
          Blanks
        </Link>
        .
      </p>
    </div>
  );
}

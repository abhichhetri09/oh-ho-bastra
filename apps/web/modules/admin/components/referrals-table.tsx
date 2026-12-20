"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  HandshakeIcon,
  MagnifyingGlassIcon,
  XIcon,
} from "@phosphor-icons/react";
import type {
  AdminReferral,
  ReferralSort,
  ReferralStatus,
  SortDir,
} from "@repo/types";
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
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { getApiError } from "@/lib/api/errors";
import { formatPriceShort } from "@/lib/money";
import { cn } from "@/lib/utils";
import { formatOrderDate } from "@/modules/checkout/lib/orders";
import {
  adminReferralsSearch,
  type AdminReferralFilters,
} from "../lib/order-filters";
import { rowClickIgnored } from "../lib/row-click";
import { useAdminReferrals } from "../queries";
import { PageNav } from "./page-nav";
import { SortableHead } from "./sortable-head";

const PATH = "/admin/referrals";
const COLUMNS = 6;

const STATUS: Record<ReferralStatus, { label: string; tone: string }> = {
  pending: { label: "Pending", tone: "border-border text-foreground" },
  earned: { label: "Paid out", tone: "border-success/40 text-success" },
  capped: { label: "Over the cap", tone: "border-clay/40 text-clay" },
  cancelled: {
    label: "Cancelled",
    tone: "border-border text-muted-foreground",
  },
};

/** When a referral pays out, or did: a date, or why there isn't one. */
function payout(r: AdminReferral): string {
  if (r.status === "earned" || r.status === "capped")
    return r.settled_at ? formatOrderDate(r.settled_at) : "—";
  if (r.status === "cancelled") return "—";
  return r.payout_at ? formatOrderDate(r.payout_at) : "Once delivered";
}

/**
 * Every referral, newest first: who referred whom, the friend's order and
 * where it is, and when the referrer's credit pays out (or did).
 */
export function ReferralsTable({ initial }: { initial: AdminReferralFilters }) {
  const [filters, setFilters] = useState(initial);
  const [search, setSearch] = useState(initial.q);
  const debounced = useDebouncedValue(search.trim(), 300);
  const referrals = useAdminReferrals(filters);
  const router = useRouter();

  useEffect(() => {
    setFilters((f) =>
      f.q === debounced ? f : { ...f, q: debounced, page: 1 },
    );
  }, [debounced]);

  useEffect(() => {
    window.history.replaceState(null, "", PATH + adminReferralsSearch(filters));
  }, [filters]);

  const outOfRange =
    referrals.isError &&
    getApiError(referrals.error)?.code === "INVALID_PAGE_PARAMETER";
  useEffect(() => {
    if (outOfRange && filters.page > 1) setFilters((f) => ({ ...f, page: 1 }));
  }, [outOfRange, filters.page]);

  const rows = referrals.data?.data ?? [];
  const meta = referrals.data?.meta;
  const sortProps = {
    sort: filters.sort,
    dir: filters.dir,
    onSort: (sort: ReferralSort, dir: SortDir) =>
      setFilters((f) => ({ ...f, sort, dir, page: 1 })),
  };

  return (
    <div className="space-y-5">
      <div className="relative">
        <MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Name or email"
          aria-label="Search referrals"
          className="h-10 pl-9"
          maxLength={100}
        />
      </div>

      <div className="flex min-h-6 items-center justify-between gap-3 text-xs text-muted-foreground">
        <p aria-live="polite">
          {meta &&
            `${meta.total} ${meta.total === 1 ? "referral" : "referrals"}`}
        </p>
        {filters.q && (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setFilters((f) => ({ ...f, page: 1, q: "" }));
            }}
            className="inline-flex items-center gap-1 hover:text-foreground"
          >
            <XIcon className="size-3" />
            Clear search
          </button>
        )}
      </div>
      <div
        className={cn(
          "overflow-hidden rounded-panel border border-border transition-opacity",
          referrals.isPlaceholderData && "opacity-60",
        )}
      >
        <Table className="min-w-[48rem]">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <SortableHead
                field="referrer"
                label="Referrer"
                natural="asc"
                {...sortProps}
              />
              <SortableHead
                field="friend"
                label="Friend"
                natural="asc"
                {...sortProps}
              />
              <TableHead>Order</TableHead>
              <SortableHead
                field="credit"
                label="Credit"
                {...sortProps}
                className="text-right"
              />
              <SortableHead
                field="status"
                label="Status"
                natural="asc"
                {...sortProps}
              />
              <TableHead>Payout</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {referrals.isPending ? (
              Array.from({ length: 4 }, (_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={COLUMNS}>
                    <Skeleton className="h-9" />
                  </TableCell>
                </TableRow>
              ))
            ) : referrals.isError && !outOfRange ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={COLUMNS} className="py-16 text-center">
                  <p className="mb-4 text-sm text-muted-foreground">
                    The referrals couldn&apos;t load.
                  </p>
                  <Button variant="outline" onClick={() => referrals.refetch()}>
                    Try again
                  </Button>
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={COLUMNS} className="py-16 text-center">
                  <HandshakeIcon
                    className="mx-auto size-8 text-muted-foreground"
                    weight="light"
                  />
                  <p className="mt-4 font-serif text-2xl">
                    {filters.q ? "No referrals match." : "No referrals yet."}
                  </p>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {filters.q
                      ? "Try part of a name or an email."
                      : "A friend's first order through a customer's link shows up here."}
                  </p>
                </TableCell>
              </TableRow>
            ) : (
              rows.map((r) => (
                <TableRow
                  key={r.id}
                  className="group cursor-pointer"
                  onClick={(e) => {
                    if (rowClickIgnored(e.target)) return;
                    router.push(`/admin/customers/${r.referrer_id}`);
                  }}
                >
                  <TableCell>
                    <Link
                      href={`/admin/customers/${r.referrer_id}`}
                      className="outline-none group-hover:underline focus-visible:underline"
                    >
                      {r.referrer_name}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {r.referrer_email}
                    </p>
                  </TableCell>
                  <TableCell className="text-sm">{r.friend_email}</TableCell>
                  <TableCell>
                    <Link
                      href={`/admin/orders/${r.order_number}`}
                      className="font-mono text-xs outline-none hover:underline focus-visible:underline"
                    >
                      OHB-{r.order_number}
                    </Link>
                    <p className="text-xs text-muted-foreground capitalize">
                      {r.order_status}
                    </p>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatPriceShort(r.reward)}
                  </TableCell>
                  <TableCell>
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2 py-0.5 text-xs",
                        STATUS[r.status].tone,
                      )}
                    >
                      {STATUS[r.status].label}
                    </span>
                  </TableCell>
                  <TableCell className="text-sm tabular-nums">
                    {payout(r)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      {meta && meta.total_pages > 1 && (
        <PageNav
          page={meta.page}
          totalPages={meta.total_pages}
          href={(page) => PATH + adminReferralsSearch({ ...filters, page })}
          onPage={(page) => {
            setFilters((f) => ({ ...f, page }));
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}
    </div>
  );
}

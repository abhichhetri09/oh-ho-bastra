"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { GenerateVariantsBody } from "@repo/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { adminGenerateVariants } from "@/lib/api/client";
import { getApiError } from "@/lib/api/errors";
import { useAdminMutation } from "../hooks/use-admin-mutation";
import { adminKeys } from "../keys";
import { useAdminBlanks, useAdminGarments } from "../queries";
import { BlankPrices, blankPriceCents } from "./blank-prices";

/**
 * Makes a product's variants from a garment: one per colour and size, each
 * on its blank, at that blank's selling price.
 */
export function GenerateVariantsDialog({
  productId,
  open,
  onClose,
}: {
  productId: string;
  open: boolean;
  onClose: () => void;
}) {
  const garments = useAdminGarments();
  const blanks = useAdminBlanks();
  const [garment, setGarment] = useState<string | null>(null);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [priceFill, setPriceFill] = useState("");
  const [error, setError] = useState<string | null>(null);

  const generate = useAdminMutation({
    mutationFn: async (body: GenerateVariantsBody) => {
      const { data } = await adminGenerateVariants({
        path: { productID: productId },
        body,
        throwOnError: true,
      });
      return data.data;
    },
    success: ({ created, skipped }) =>
      created === 0
        ? "The product already has all of them"
        : `${created} variant${created === 1 ? "" : "s"} added` +
          (skipped > 0 ? ` (${skipped} it had already)` : ""),
    failure: "Couldn't add the variants.",
    quietOnFieldErrors: true,
    invalidate: [
      adminKeys.variants(productId),
      adminKeys.products(),
      adminKeys.blanks(),
      adminKeys.inventory(),
      adminKeys.stats(),
      adminKeys.counts(),
    ],
    onSuccess: () => close(),
  });

  function close() {
    setGarment(null);
    setPrices({});
    setPriceFill("");
    setError(null);
    onClose();
  }

  const list = garments.data ?? [];
  const chosen = garment ?? list[0]?.garment ?? null;
  const items = list.map((g) => ({
    value: g.garment,
    label: `${g.garment} (${g.blank_count})`,
  }));
  const linked = useMemo(() => {
    if (!chosen) return [];
    return (blanks.data ?? []).filter(
      (blank) => blank.garment?.toLowerCase() === chosen.toLowerCase(),
    );
  }, [blanks.data, chosen]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!chosen) return;
    const pricesBody = blankPriceCents(linked, prices);
    if (!pricesBody) {
      setError("Give each blank a selling price, like 25.00.");
      return;
    }
    generate.mutate(
      { garment: chosen, prices: pricesBody },
      {
        onError: (err) => {
          const field = getApiError(err)?.errors?.[0];
          if (field) setError(field.message);
        },
      },
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && !generate.isPending && close()}
    >
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit} noValidate className="space-y-5">
          <DialogHeader>
            <DialogTitle>Add variants from a garment</DialogTitle>
            <DialogDescription>
              Adds one variant for every colour and size of the garment, each
              printed on its blank and using the product&apos;s images. Ones the
              product already has are left as they are.
            </DialogDescription>
          </DialogHeader>

          {garments.isPending ? (
            <Skeleton className="h-10" />
          ) : list.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No garments yet. Add one under{" "}
              <Link href="/admin/blanks" className="underline">
                Catalog → Blanks
              </Link>
              .
            </p>
          ) : (
            <>
              <Field>
                <FieldLabel className="eyebrow !text-foreground">
                  Garment
                </FieldLabel>
                <Select
                  value={chosen}
                  onValueChange={(v) => {
                    setGarment(v);
                    setPrices({});
                    setPriceFill("");
                    setError(null);
                  }}
                  items={items}
                >
                  <SelectTrigger aria-label="Garment" className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {items.map((g) => (
                      <SelectItem key={g.value} value={g.value}>
                        {g.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel className="eyebrow !text-foreground">
                  Selling price
                </FieldLabel>
                <BlankPrices
                  blanks={linked}
                  prices={prices}
                  fill={priceFill}
                  onFill={setPriceFill}
                  onPrice={(blankId, value) => {
                    setPrices((current) => ({ ...current, [blankId]: value }));
                    setError(null);
                  }}
                  onUseFill={() => {
                    if (!priceFill.trim()) return;
                    setPrices(
                      Object.fromEntries(
                        linked.map((blank) => [blank.id, priceFill]),
                      ),
                    );
                    setError(null);
                  }}
                />
              </Field>
            </>
          )}
          {error && <p className="text-xs text-destructive">{error}</p>}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={close}
              disabled={generate.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!chosen || generate.isPending}>
              {generate.isPending ? "Adding…" : "Add variants"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

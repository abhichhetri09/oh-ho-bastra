"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  DotsThreeIcon,
  PencilSimpleIcon,
  StackIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import type { AdminVariant, OptionType } from "@repo/types";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { adminDeleteVariant } from "@/lib/api/client";
import { formatPrice } from "@/lib/money";
import { swatchFill } from "@/lib/swatches";
import { useAdminMutation } from "../hooks/use-admin-mutation";
import { adminKeys } from "../keys";
import { rowClickIgnored } from "../lib/row-click";
import type { StoredImage } from "../lib/upload";
import { useAdminVariants } from "../queries";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { Panel } from "./panel";
import { ActiveBadge } from "./status-badge";
import { PriceInput } from "./price-input";
import { StockInput } from "./stock-input";
import { GenerateVariantsDialog } from "./generate-variants-dialog";
import { VariantDialog } from "./variant-dialog";

function variantLabel(v: AdminVariant): string {
  return v.options.map((o) => o.value).join(" / ") || "Default";
}

function isSizeName(name: string) {
  return /^(sizes?)$/i.test(name.trim());
}

function isColourOption(name: string, type: OptionType) {
  return type === "color" || /^(colou?rs?)$/i.test(name.trim());
}

function optionOf(
  variant: AdminVariant,
  kind: "size" | "colour" | "garment",
): AdminVariant["options"][number] | undefined {
  return variant.options.find((o) =>
    kind === "size"
      ? isSizeName(o.name)
      : kind === "garment"
        ? /^garment$/i.test(o.name.trim())
        : isColourOption(o.name, o.type),
  );
}

/** The product's variants: stock edited in place, the rest in a dialog. */
export function VariantsPanel({
  productId,
  productImages,
  openVariantId,
}: {
  productId: string;
  productImages: StoredImage[];
  /** Opens this variant's edit dialog once the list has loaded. */
  openVariantId?: string;
}) {
  const router = useRouter();
  const variants = useAdminVariants(productId);
  const [editing, setEditing] = useState<AdminVariant | "new" | null>(null);
  const [deleting, setDeleting] = useState<AdminVariant | null>(null);
  const [generating, setGenerating] = useState(false);
  const list = variants.data ?? [];
  // Open ?variant= once per id, so closing the dialog doesn't reopen it
  // while the URL is still catching up.
  const openedFromUrl = useRef<string | null>(null);

  useEffect(() => {
    if (!openVariantId || !variants.data) return;
    if (openedFromUrl.current === openVariantId) return;
    openedFromUrl.current = openVariantId;
    const match = variants.data.find((v) => v.id === openVariantId);
    if (match) setEditing(match);
  }, [openVariantId, variants.data]);

  // Create lands on #variants. The panel mounts after the product loads, so
  // the browser's hash scroll has already missed it.
  useEffect(() => {
    if (window.location.hash !== "#variants") return;
    const frame = requestAnimationFrame(() => {
      document.getElementById("variants")?.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [productId, variants.isSuccess]);

  function closeEditor() {
    setEditing(null);
    if (openVariantId) {
      router.replace(`/admin/products/${productId}#variants`, {
        scroll: false,
      });
    }
  }

  // Option names and types in use, so a new variant starts with the same.
  const options = useMemo(() => {
    const seen = new Map<string, OptionType>();
    for (const v of variants.data ?? []) {
      for (const o of v.options)
        if (!seen.has(o.name)) seen.set(o.name, o.type);
    }
    return [...seen].map(([name, type]) => ({ name, type }));
  }, [variants.data]);

  const remove = useAdminMutation({
    mutationFn: async (variant: AdminVariant) => {
      await adminDeleteVariant({
        path: { productID: productId, variantID: variant.id },
        throwOnError: true,
      });
    },
    success: "Variant deleted",
    failure: "Couldn't delete the variant.",
    invalidate: [
      adminKeys.variants(productId),
      adminKeys.products(),
      adminKeys.stats(),
      adminKeys.inventory(),
      adminKeys.counts(),
    ],
    onSuccess: () => setDeleting(null),
  });

  const noDefault =
    variants.isSuccess && list.length > 0 && !list.some((v) => v.is_default);

  return (
    <Panel
      id="variants"
      title="Variants"
      hint={variants.isSuccess ? String(list.length) : undefined}
      action={
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setGenerating(true)}
          >
            <StackIcon data-icon="inline-start" />
            Add from garment
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setEditing("new")}
            // The dialog needs the existing options (and whether there are any).
            disabled={!variants.isSuccess}
          >
            <PlusIcon data-icon="inline-start" />
            Add variant
          </Button>
        </div>
      }
      className="[&>div]:p-0"
    >
      {noDefault && (
        <p className="border-b border-border bg-clay/8 px-5 py-3 text-xs text-clay">
          No variant is the default, so the store doesn&apos;t list this
          product. Edit one and switch on Default.
        </p>
      )}
      {variants.isPending ? (
        <div className="space-y-2 p-5">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : variants.isError ? (
        <div className="p-5 text-sm text-muted-foreground">
          The variants couldn&apos;t load.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => variants.refetch()}
          >
            Try again
          </button>
        </div>
      ) : list.length === 0 ? (
        <div className="px-5 py-12 text-center">
          <p className="font-serif text-2xl">No variants yet.</p>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
            A variant holds the price, stock and options (such as size and
            colour). The store lists the product once it has a default one.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button onClick={() => setGenerating(true)}>
              <StackIcon data-icon="inline-start" />
              Add all from a garment
            </Button>
            <Button variant="outline" onClick={() => setEditing("new")}>
              <PlusIcon data-icon="inline-start" />
              Add one variant
            </Button>
          </div>
        </div>
      ) : (
        <Table className="min-w-[52rem]">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-14 pl-5">
                <span className="sr-only">Photo</span>
              </TableHead>
              <TableHead>Garment</TableHead>
              <TableHead>Colour</TableHead>
              <TableHead>Size</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead className="pr-8 text-right">Stock</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-12 pr-5">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((variant) => (
              <TableRow
                key={variant.id}
                className="group cursor-pointer"
                onClick={(e) => {
                  if (rowClickIgnored(e.target)) return;
                  setEditing(variant);
                }}
              >
                <TableCell className="pl-5">
                  <span className="relative block h-12 w-10 overflow-hidden rounded-media bg-surface">
                    {variant.images[0] && (
                      <Image
                        src={variant.images[0]}
                        alt=""
                        fill
                        sizes="40px"
                        className="object-cover"
                      />
                    )}
                  </span>
                </TableCell>
                <TableCell>
                  <OptionValue option={optionOf(variant, "garment")} />
                </TableCell>
                <TableCell>
                  <OptionValue option={optionOf(variant, "colour")} />
                  {variant.is_default && (
                    <span className="mt-1 block font-mono text-[0.5625rem] tracking-[0.14em] text-clay uppercase">
                      Default
                    </span>
                  )}
                  {!variant.is_active && (
                    <span className="sm:hidden">
                      <ActiveBadge active={false} />
                    </span>
                  )}
                </TableCell>
                <TableCell>
                  <OptionValue option={optionOf(variant, "size")} />
                </TableCell>
                <TableCell className="font-mono text-[0.625rem] text-muted-foreground">
                  {variant.sku ?? "—"}
                </TableCell>
                <TableCell className="pr-8 text-right tabular-nums">
                  <PriceInput
                    productId={productId}
                    variant={variant}
                    label={variantLabel(variant)}
                    isDisabled={true}
                  />
                  <OfferNote variant={variant} />
                </TableCell>
                <TableCell className="pr-8 text-right">
                  <StockInput
                    productId={productId}
                    variantId={variant.id}
                    stock={variant.stock}
                    label={variantLabel(variant)}
                    isDisabled={true}
                  />
                </TableCell>
                <TableCell>
                  <ActiveBadge active={variant.is_active} />
                </TableCell>
                <TableCell className="pr-5">
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      className={buttonVariants({
                        variant: "ghost",
                        size: "icon-sm",
                      })}
                      aria-label={`Actions for ${variantLabel(variant)}`}
                    >
                      <DotsThreeIcon className="size-5" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-40 p-1">
                      <DropdownMenuItem onClick={() => setEditing(variant)}>
                        <PencilSimpleIcon />
                        Edit
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => setDeleting(variant)}
                      >
                        <TrashIcon />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <VariantDialog
        productId={productId}
        productImages={productImages}
        editing={editing}
        options={options}
        first={list.length === 0}
        onClose={closeEditor}
      />

      <GenerateVariantsDialog
        productId={productId}
        open={generating}
        onClose={() => setGenerating(false)}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this variant?"
        description={
          <>
            <span className="text-foreground">
              {deleting && variantLabel(deleting)}
            </span>{" "}
            is removed for good and leaves any bags it is in. Orders keep their
            own copy. To stop selling it for now, switch off Active instead.
            {deleting?.is_default &&
              " It is the default variant: choose another default afterwards, or the store stops listing the product."}
          </>
        }
        confirmLabel="Delete variant"
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </Panel>
  );
}

function OptionValue({
  option,
}: {
  option: AdminVariant["options"][number] | undefined;
}) {
  if (!option) return <span className="text-muted-foreground">—</span>;
  const color =
    option.type === "color" ? swatchFill(option.value, option.hex) : null;
  return (
    <span className="inline-flex items-center gap-2 text-[0.8125rem]">
      {color && (
        <span
          aria-hidden
          className="size-3 shrink-0 rounded-full ring-1 ring-foreground/25"
          style={{ backgroundColor: color }}
        />
      )}
      {option.value}
    </span>
  );
}

const endFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
});

/** Under the price: its offer (or that the offer ended), if it has one. */
function OfferNote({ variant }: { variant: AdminVariant }) {
  if (variant.offer_price === null) return null;
  const ends = variant.offer_expires_at
    ? new Date(variant.offer_expires_at)
    : null;
  if (ends && ends <= new Date()) {
    return (
      <span className="block pr-2 text-[0.625rem] text-muted-foreground">
        Offer ended
      </span>
    );
  }
  return (
    <span className="block pr-2 text-[0.625rem] text-muted-foreground">
      Offer{" "}
      <span className="text-clay">{formatPrice(variant.offer_price)}</span>
      {ends && ` until ${endFormat.format(ends)}`}
    </span>
  );
}

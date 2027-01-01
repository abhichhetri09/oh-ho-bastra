"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, m } from "motion/react";
import {
  CheckIcon,
  MinusIcon,
  PlusIcon,
  SpinnerIcon,
  XIcon,
} from "@phosphor-icons/react";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import {
  MAX_LINE_QUANTITY,
  type Cart,
  type ProductWithPrice,
  type RecommendationSource,
  type StorefrontVariant,
} from "@repo/types";
import { Button } from "@/components/ui/button";
import { getRecommendations } from "@/lib/api/client";
import { EASE_OUT } from "@/lib/motion";
import { swatchFill, swatchInk } from "@/lib/swatches";
import { cn } from "@/lib/utils";
import { catalogKeys } from "@/modules/catalog/keys";
import { Price } from "@/modules/catalog/components/price";
import { optionLabel } from "@/modules/catalog/lib/option-order";
import {
  findVariant,
  isSoldOut,
  optionGroups,
  pickOption,
  selectionOf,
  shopperGroups,
  type Selection,
} from "@/modules/catalog/lib/variants";
import { fetchProductVariants } from "@/modules/catalog/queries";
import { useCartMutations } from "../hooks/use-cart-mutations";
import { productPreview } from "../lib/cart-math";
import { flyToBag } from "../lib/fly-to-bag";
import { useCart } from "../queries";

const PICKS = 4;

/** What the rail is called, by where its picks came from. */
const TITLES: Record<RecommendationSource, string> = {
  bought_together: "People also bought",
  similar: "You may also like",
  featured: "You may also like",
};

/**
 * Suggestions for the bag: what people bought with its products, else
 * similar ones, else the store's featured ones (the API decides, and says
 * which). Shared by the drawer and the bag page, and cached for a while
 * per bag: it doesn't need to be fresher than that.
 */
function useRecommendations(inBag: string[]) {
  const ids = [...new Set(inBag)].sort();
  return useQuery({
    queryKey: [...catalogKeys.all, "recommendations", ids],
    queryFn: async ({ signal }) => {
      const { data } = await getRecommendations({
        query: { product_ids: ids.join(",") },
        signal,
        throwOnError: true,
      });
      return data.data;
    },
    staleTime: 5 * 60_000,
    // The last bag's picks stay up while the next bag's load.
    placeholderData: keepPreviousData,
  });
}

/** How long an added pick shows its tick before leaving the rail. */
const ADDED_FOR = 900;

/**
 * A few products the shopper might add, leaving out what's already in the
 * bag and anything sold out. Each opens its product page, or its + opens a
 * small colour, size and quantity picker so it can go in the bag from here.
 */
export function YouMayAlsoLike({
  inBag,
  onNavigate,
  className,
}: {
  /** Product IDs already in the bag. */
  inBag: string[];
  onNavigate?: () => void;
  className?: string;
}) {
  const picks = useRecommendations(inBag);
  // Just added: kept a moment so the tick shows before the card leaves
  // (the bag changed, so the next picks may not hold it).
  const [held, setHeld] = useState<ProductWithPrice[]>([]);
  const shown = picks.data?.products ?? [];
  const products = [
    ...shown.filter((p) => p.in_stock && !inBag.includes(p.id)),
    ...held.filter(
      (h) => !shown.some((p) => p.id === h.id && !inBag.includes(p.id)),
    ),
  ].slice(0, PICKS);
  if (products.length === 0) return null;

  function hold(product: ProductWithPrice) {
    setHeld((ps) => [...ps, product]);
    setTimeout(
      () => setHeld((ps) => ps.filter((x) => x.id !== product.id)),
      ADDED_FOR,
    );
  }

  return (
    <section className={cn("space-y-3", className)}>
      <p className="eyebrow">{TITLES[picks.data?.source ?? "featured"]}</p>
      <ul className="no-scrollbar -mx-5 flex snap-x gap-3 overflow-x-auto px-5">
        <AnimatePresence initial={false}>
          {products.map((product) => (
            <PickCard
              key={product.id}
              product={product}
              onAdded={() => hold(product)}
              onNavigate={onNavigate}
            />
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}

type QuickState = "idle" | "loading" | "choosing" | "added";

function PickCard({
  product,
  onAdded,
  onNavigate,
}: {
  product: ProductWithPrice;
  onAdded: () => void;
  onNavigate?: () => void;
}) {
  const href = `/products/${product.slug}`;
  const queryClient = useQueryClient();
  const { add } = useCartMutations();
  const cart = useCart().data;
  const [state, setState] = useState<QuickState>("idle");
  const [variants, setVariants] = useState<StorefrontVariant[]>([]);
  const [selection, setSelection] = useState<Selection>({});
  const [quantity, setQuantity] = useState(1);
  const plus = useRef<HTMLButtonElement>(null);
  const choosing = state === "choosing";

  function addVariant(
    variant: StorefrontVariant,
    from: HTMLElement,
    count: number,
  ) {
    // The listing has no variant stock or photos; the variant brings both.
    const preview = productPreview(
      { ...product, stock: variant.stock, variant_images: variant.images },
      variant,
    );
    flyToBag(from, preview.image);
    setState("added");
    onAdded();
    add.mutate(
      { variant_id: variant.id, quantity: count, preview, announce: true },
      // The hook rolls back and says why; the card comes back as it was.
      { onError: () => setState("idle") },
    );
  }

  async function start() {
    if (state !== "idle") return;
    setState("loading");
    let loaded: StorefrontVariant[];
    try {
      // Shared with the product page's live stock; a tap on another card
      // for the same product, or a second tap, needn't ask again.
      loaded = await queryClient.fetchQuery({
        queryKey: catalogKeys.product(product.slug),
        queryFn: ({ signal }) => fetchProductVariants(product.slug, signal),
        staleTime: 30_000,
      });
    } catch {
      setState("idle");
      toast.error("Couldn't load sizes. Try again.");
      return;
    }
    const first = defaultVariant(product.name, loaded);
    if (!first) {
      setState("idle");
      toast.error("This one is sold out.");
      return;
    }
    setVariants(loaded);
    setSelection(selectionOf(first));
    setQuantity(1);
    setState("choosing");
  }

  function cancel() {
    setState("idle");
    plus.current?.focus();
  }

  function choose(name: string, value: string) {
    const next = pickOption(variants, selection, name, value);
    if (!next) return;
    setSelection(selectionOf(next));
    setQuantity(1);
  }

  const chosen = findVariant(variants, selection);
  const left = chosen ? remaining(cart, chosen) : 0;

  return (
    <m.li
      layout="position"
      exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.25 } }}
      transition={{ duration: 0.45, ease: EASE_OUT }}
      className={cn(
        "carousel-item shrink-0 snap-start space-y-2",
        choosing ? "w-44" : "w-32",
      )}
    >
      <div className="group relative aspect-[4/5] overflow-hidden rounded-media bg-surface">
        <Link
          href={href}
          onClick={onNavigate}
          tabIndex={-1}
          aria-hidden
          className={cn("absolute inset-0", choosing && "pointer-events-none")}
        >
          {product.images[0] && (
            <Image
              src={product.images[0]}
              alt=""
              fill
              sizes={choosing ? "176px" : "128px"}
              className="object-cover transition-transform duration-700 ease-out-expo group-hover:scale-[1.04]"
            />
          )}
        </Link>
        <AnimatePresence initial={false}>
          {choosing && chosen ? (
            <QuickPick
              key="pick"
              productName={product.name}
              variants={variants}
              selection={selection}
              quantity={Math.min(quantity, Math.max(left, 1))}
              left={left}
              onChoose={choose}
              onQuantity={setQuantity}
              onAdd={(from) =>
                addVariant(chosen, from, Math.min(quantity, left))
              }
              onCancel={cancel}
            />
          ) : (
            <m.div
              key="plus"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{ duration: 0.2, ease: EASE_OUT }}
              className="absolute right-1.5 bottom-1.5"
            >
              <Button
                ref={plus}
                variant="secondary"
                size="icon-sm"
                className="rounded-full shadow-sm"
                aria-label={
                  state === "added"
                    ? `Added ${product.name} to bag`
                    : `Add ${product.name} to bag`
                }
                aria-busy={state === "loading"}
                // Not disabled: the spinner and tick stay at full strength.
                aria-disabled={state !== "idle"}
                onClick={() => void start()}
              >
                {state === "loading" ? (
                  <SpinnerIcon className="animate-spin" />
                ) : state === "added" ? (
                  <CheckIcon weight="bold" />
                ) : (
                  <PlusIcon weight="bold" />
                )}
              </Button>
            </m.div>
          )}
        </AnimatePresence>
      </div>
      <Link
        href={href}
        onClick={onNavigate}
        className="group block space-y-0.5"
      >
        <p className="truncate text-xs group-hover:underline">{product.name}</p>
        <Price
          price={product.price}
          selling={product.selling_price}
          offer={product.offer_price}
          className="text-xs"
        />
      </Link>
    </m.li>
  );
}

/** An in-stock variant, preferring a colour named on the card. */
function defaultVariant(
  productName: string,
  variants: StorefrontVariant[],
): StorefrontVariant | undefined {
  const inStock = variants.filter((variant) => variant.stock > 0);
  return (
    inStock.find((variant) =>
      variant.options.some(
        (option) =>
          option.type === "color" && productName.includes(option.value),
      ),
    ) ?? inStock[0]
  );
}

/** How many more of this variant can still go in the bag. */
function remaining(cart: Cart | undefined, variant: StorefrontVariant): number {
  const held = (cart?.items ?? [])
    .filter(
      (line) =>
        line.variant_id === variant.id ||
        (variant.blank_id != null && line.blank_id === variant.blank_id),
    )
    .reduce((sum, line) => sum + line.quantity, 0);
  return Math.max(0, Math.min(variant.stock, MAX_LINE_QUANTITY) - held);
}

/**
 * Colour, size and quantity over the photo, small enough for the bag rail.
 * Escape or the cross puts the + back. Sold-out values stay visible.
 */
function QuickPick({
  productName,
  variants,
  selection,
  quantity,
  left,
  onChoose,
  onQuantity,
  onAdd,
  onCancel,
}: {
  productName: string;
  variants: StorefrontVariant[];
  selection: Selection;
  quantity: number;
  left: number;
  onChoose: (name: string, value: string) => void;
  onQuantity: (quantity: number) => void;
  onAdd: (from: HTMLElement) => void;
  onCancel: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const groups = shopperGroups(optionGroups(variants)).filter(
    (group) => group.values.length > 1,
  );
  const canAdd = left > 0;

  useEffect(() => {
    const first = [
      ...(panel.current?.querySelectorAll<HTMLButtonElement>(
        "button:enabled",
      ) ?? []),
    ].find((button) => button.getAttribute("aria-label") !== "Cancel");
    first?.focus();
  }, []);

  return (
    <m.div
      ref={panel}
      role="group"
      aria-label={`Add ${productName}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ duration: 0.25, ease: EASE_OUT }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onCancel();
        }
      }}
      className="absolute inset-x-1 bottom-1 max-h-[calc(100%-0.5rem)] space-y-1.5 overflow-y-auto rounded-control bg-background/95 p-1.5 shadow-sm backdrop-blur-sm"
    >
      <div className="flex items-center justify-between">
        <span className="eyebrow text-[0.625rem]">Add</span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Cancel"
          onClick={onCancel}
          className="-my-1 size-6"
        >
          <XIcon />
        </Button>
      </div>
      {groups.map((group) => (
        <div key={group.name} className="space-y-1">
          <p className="text-[0.625rem] text-muted-foreground">
            {optionLabel(group.name)}
          </p>
          <div className="flex flex-wrap gap-1">
            {group.values.map((value) => {
              const selected = selection[group.name] === value;
              const soldOut = isSoldOut(variants, selection, group.name, value);
              const label = `${optionLabel(group.name)} ${value}${soldOut ? ", sold out" : ""}`;
              if (group.type === "color") {
                const fill = swatchFill(value, group.hexes[value]);
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={selected}
                    aria-label={label}
                    title={soldOut ? `${value}, sold out` : value}
                    onClick={() => onChoose(group.name, value)}
                    className={cn(
                      "relative size-6 rounded-full shadow-[inset_0_0_0_1px_var(--border)]",
                      selected
                        ? "ring-[1.5px] ring-foreground ring-offset-1 ring-offset-background"
                        : "ring-1 ring-transparent",
                      soldOut && "opacity-55",
                    )}
                    style={fill ? { background: fill } : undefined}
                  >
                    {!fill && (
                      <span className="px-0.5 text-[0.5rem] leading-none">
                        {value.slice(0, 2)}
                      </span>
                    )}
                    {soldOut && fill && (
                      <span
                        aria-hidden
                        className="absolute inset-[2px] rounded-full"
                        style={{
                          background: `linear-gradient(to top right, transparent calc(50% - 0.7px), ${swatchInk(fill)} 50%, transparent calc(50% + 0.7px))`,
                        }}
                      />
                    )}
                  </button>
                );
              }
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={selected}
                  aria-label={label}
                  onClick={() => onChoose(group.name, value)}
                  className={cn(
                    "h-6 min-w-6 rounded-control border px-1 text-[0.625rem] tabular-nums",
                    selected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border",
                    soldOut && "text-muted-foreground line-through",
                  )}
                >
                  {value}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <div className="flex items-center gap-1">
        <div
          className="inline-flex h-7 items-center rounded-control border border-border"
          role="group"
          aria-label={`Quantity of ${productName}`}
        >
          <button
            type="button"
            className="flex size-7 items-center justify-center text-muted-foreground disabled:opacity-30"
            onClick={() => onQuantity(quantity - 1)}
            disabled={quantity <= 1}
            aria-label="Decrease quantity"
          >
            <MinusIcon className="size-3" />
          </button>
          <output className="w-5 text-center text-[0.6875rem] tabular-nums">
            {quantity}
          </output>
          <button
            type="button"
            className="flex size-7 items-center justify-center text-muted-foreground disabled:opacity-30"
            onClick={() => onQuantity(quantity + 1)}
            disabled={!canAdd || quantity >= left}
            aria-label="Increase quantity"
          >
            <PlusIcon className="size-3" />
          </button>
        </div>
        <Button
          size="sm"
          className="h-7 flex-1 px-2 text-xs"
          disabled={!canAdd}
          onClick={(event) => onAdd(event.currentTarget)}
        >
          {canAdd ? "Add" : "In bag"}
        </Button>
      </div>
    </m.div>
  );
}

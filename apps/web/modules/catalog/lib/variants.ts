import type { OptionType, StorefrontVariant } from "@repo/types";
import { compareOptionValues } from "./option-order";

export type OptionGroup = {
  name: string;
  type: OptionType;
  values: string[];
  hexes: Record<string, string>;
};

/**
 * Each option with its distinct values in shopper order (XS before S).
 * Colour options come first, then the rest in first-seen order.
 */
export function optionGroups(variants: StorefrontVariant[]): OptionGroup[] {
  const groups = new Map<string, OptionGroup>();
  for (const variant of variants) {
    for (const { name, value, type, hex } of variant.options) {
      const group = groups.get(name) ?? { name, type, values: [], hexes: {} };
      if (type === "color") group.type = "color";
      if (!group.values.includes(value)) group.values.push(value);
      if (hex) group.hexes[value] = hex;
      groups.set(name, group);
    }
  }
  return [...groups.values()]
    .map((g) => ({ ...g, values: [...g.values].sort(compareOptionValues) }))
    .sort((a, b) => Number(b.type === "color") - Number(a.type === "color"));
}

export type Selection = Record<string, string>;

export function selectionOf(variant: StorefrontVariant): Selection {
  return Object.fromEntries(variant.options.map((o) => [o.name, o.value]));
}

/** The variant whose options are exactly selection, if any. */
export function findVariant(
  variants: StorefrontVariant[],
  selection: Selection,
): StorefrontVariant | undefined {
  return variants.find(
    (v) =>
      v.options.length === Object.keys(selection).length &&
      v.options.every((o) => selection[o.name] === o.value),
  );
}

/**
 * Picking value for option name: the variant with that value that keeps as
 * many of the other current choices as possible, so switching size keeps
 * the colour when that combination exists.
 */
export function pickOption(
  variants: StorefrontVariant[],
  selection: Selection,
  name: string,
  value: string,
): StorefrontVariant | undefined {
  let best: StorefrontVariant | undefined;
  let bestScore = -1;
  for (const variant of variants) {
    const options = selectionOf(variant);
    if (options[name] !== value) continue;
    const score = Object.entries(selection).filter(
      ([n, v]) => n !== name && options[n] === v,
    ).length;
    if (score > bestScore) {
      best = variant;
      bestScore = score;
    }
  }
  return best;
}

/** Whether value of option name exists alongside the other current choices. */
export function isAvailable(
  variants: StorefrontVariant[],
  selection: Selection,
  name: string,
  value: string,
): boolean {
  return variants.some((variant) => {
    const options = selectionOf(variant);
    return (
      options[name] === value &&
      Object.entries(selection).every(
        ([n, v]) => n === name || options[n] === v,
      )
    );
  });
}

function isSizeName(name: string) {
  return /^(sizes?)$/i.test(name.trim());
}

function isGarmentName(name: string) {
  return /^garment$/i.test(name.trim());
}

/**
 * Groups a shopper needs to pick. A garment with one value is not a choice:
 * the same design can later be printed on a tee and a hoodie, and then the
 * shopper picks which.
 */
export function shopperGroups(groups: OptionGroup[]): OptionGroup[] {
  return groups.filter(
    (group) => !isGarmentName(group.name) || group.values.length > 1,
  );
}

/**
 * A value is sold out when every matching variant has no stock. Size looks
 * at the current colour (and garment). Colour and garment look across
 * sizes, so Black stays for sale when only Black XS is gone.
 */
export function isSoldOut(
  variants: StorefrontVariant[],
  selection: Selection,
  name: string,
  value: string,
): boolean {
  const sizePick = isSizeName(name);
  const matches = variants.filter((variant) => {
    const options = selectionOf(variant);
    if (options[name] !== value) return false;
    return Object.entries(selection).every(([n, v]) => {
      if (n === name) return true;
      if (!sizePick && isSizeName(n)) return true;
      return options[n] === v;
    });
  });
  return matches.length > 0 && matches.every((variant) => variant.stock === 0);
}

/** One value of the option a quick add asks for, and the variant it adds. */
export type QuickChoice = { value: string; variant: StorefrontVariant };

/**
 * How a quick add (no product page) buys this product: the only variant in
 * stock goes straight in; when the variants differ by just one option
 * (size), its values are offered, sold-out ones included to show they're
 * gone; anything more ambiguous (colour and size) needs the product page.
 */
export type QuickAddPlan =
  | { kind: "add"; variant: StorefrontVariant }
  | { kind: "choose"; name: string; choices: QuickChoice[] }
  | { kind: "page" };

export function quickAddPlan(variants: StorefrontVariant[]): QuickAddPlan {
  const inStock = variants.filter((v) => v.stock > 0);
  const [only] = inStock;
  if (!only) return { kind: "page" };
  if (inStock.length === 1) return { kind: "add", variant: only };
  const varying = optionGroups(variants).filter((g) => g.values.length > 1);
  const group = varying[0];
  if (varying.length !== 1 || !group) return { kind: "page" };
  const choices: QuickChoice[] = [];
  for (const value of group.values) {
    const matches = variants.filter((v) =>
      v.options.some((o) => o.name === group.name && o.value === value),
    );
    // Two variants with the same value differ some other way: ambiguous.
    const [match] = matches;
    if (!match || matches.length !== 1) return { kind: "page" };
    choices.push({ value, variant: match });
  }
  return { kind: "choose", name: group.name, choices };
}

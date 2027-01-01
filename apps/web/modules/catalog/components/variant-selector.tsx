"use client";

import type { StorefrontVariant } from "@repo/types";
import { swatchFill, swatchInk } from "@/lib/swatches";
import { cn } from "@/lib/utils";
import { optionLabel } from "../lib/option-order";
import {
  isAvailable,
  isSoldOut,
  type OptionGroup,
  type Selection,
} from "../lib/variants";

/**
 * Colour swatches and size pills. A sold-out value stays selectable so the
 * shopper can see it is gone; a value with no variant alongside the other
 * choices is dashed.
 */
export function VariantSelector({
  groups,
  variants,
  selection,
  onChoose,
}: {
  groups: OptionGroup[];
  variants: StorefrontVariant[];
  selection: Selection;
  onChoose: (name: string, value: string) => void;
}) {
  return (
    <div className="space-y-6">
      {groups.map((group) => {
        const selectedValue = selection[group.name];
        const selectedSoldOut =
          selectedValue !== undefined &&
          isSoldOut(variants, selection, group.name, selectedValue);
        return (
          <fieldset key={group.name} className="space-y-3">
            <legend className="flex items-baseline gap-2 text-[0.8125rem]">
              <span className="eyebrow">{optionLabel(group.name)}</span>
              <span>{selectedValue}</span>
              {selectedSoldOut && (
                <span className="text-muted-foreground">Sold out</span>
              )}
            </legend>
            <div className="flex flex-wrap gap-2">
              {group.values.map((value) => {
                const selected = selectedValue === value;
                const available = isAvailable(
                  variants,
                  selection,
                  group.name,
                  value,
                );
                const soldOut = isSoldOut(
                  variants,
                  selection,
                  group.name,
                  value,
                );
                const label = `${optionLabel(group.name)} ${value}${soldOut ? ", sold out" : ""}`;

                return group.type === "color" ? (
                  <Swatch
                    key={value}
                    value={value}
                    hex={group.hexes[value]}
                    selected={selected}
                    soldOut={soldOut}
                    label={label}
                    onClick={() => onChoose(group.name, value)}
                  />
                ) : (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={selected}
                    aria-label={label}
                    onClick={() => onChoose(group.name, value)}
                    className={cn(
                      "relative h-11 min-w-14 rounded-control border px-4 text-[0.8125rem] tabular-nums transition-[color,background-color,border-color,opacity] duration-200",
                      selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border hover:border-foreground",
                      !available &&
                        !selected &&
                        "border-dashed text-muted-foreground",
                      soldOut &&
                        !selected &&
                        "border-dashed bg-muted/50 text-muted-foreground line-through decoration-foreground/45",
                      soldOut &&
                        selected &&
                        "border-primary/70 bg-primary/75 text-primary-foreground/80 line-through decoration-primary-foreground/80",
                    )}
                  >
                    {value}
                  </button>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}

function Swatch({
  value,
  hex,
  selected,
  soldOut,
  label,
  onClick,
}: {
  value: string;
  hex?: string;
  selected: boolean;
  soldOut: boolean;
  label: string;
  onClick: () => void;
}) {
  const color = swatchFill(value, hex);
  // A colour with no swatch and no saved hex stays a labelled box, so the
  // shop does not guess a colour.
  if (!color) {
    return (
      <button
        type="button"
        aria-pressed={selected}
        aria-label={label}
        onClick={onClick}
        className={cn(
          "h-11 rounded-control border px-4 text-[0.8125rem] transition-colors",
          selected
            ? "border-primary bg-primary text-primary-foreground ring-[1.5px] ring-foreground ring-offset-2 ring-offset-background"
            : "border-border hover:border-foreground",
          soldOut && "text-muted-foreground line-through",
        )}
      >
        {value}
      </button>
    );
  }
  const ink = swatchInk(color);
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={label}
      title={soldOut ? `${value}, sold out` : value}
      onClick={onClick}
      className={cn(
        "relative size-10 rounded-full ring-offset-[3px] ring-offset-background transition-[box-shadow,transform,opacity] duration-300 ease-out-expo hover:scale-105",
        selected
          ? "ring-[1.5px] ring-foreground"
          : "ring-1 ring-transparent hover:ring-border",
        // A hairline keeps white and cream swatches visible on paper.
        "shadow-[inset_0_0_0_1px_var(--border)]",
        soldOut && "opacity-55 hover:opacity-80",
      )}
      style={{ background: color }}
    >
      {soldOut && (
        <span
          aria-hidden
          className="absolute inset-[3px] rounded-full"
          style={{
            background: `linear-gradient(to top right, transparent calc(50% - 0.9px), ${ink} 50%, transparent calc(50% + 0.9px))`,
          }}
        />
      )}
    </button>
  );
}

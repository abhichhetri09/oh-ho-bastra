"use client";

import { PlusIcon, XIcon } from "@phosphor-icons/react";
import type { AdminBlank } from "@repo/types";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BlankPrices, blankPriceCents } from "./blank-prices";

export const NO_GARMENT = "none";

export type GarmentDraft = {
  id: string;
  garment: string;
  prices: Record<string, string>;
  fill: string;
  picked: Record<string, boolean>;
};

export type GarmentLink = {
  garment: string;
  blank_ids: string[];
  prices: { blank_id: string; selling_price: number }[];
};

/** Sorted name=value pairs, the same key the API skips a combination by. */
export const blankKey = (options: { name: string; value: string }[]) =>
  options
    .map((option) => `${option.name}=${option.value}`)
    .sort()
    .join("|");

export function newGarmentDraft(garment = NO_GARMENT): GarmentDraft {
  return {
    id: crypto.randomUUID(),
    garment,
    prices: {},
    fill: "",
    picked: {},
  };
}

export function blanksOf(blanks: AdminBlank[], garment: string) {
  if (!garment || garment === NO_GARMENT) return [];
  return blanks.filter(
    (blank) => blank.garment?.toLowerCase() === garment.toLowerCase(),
  );
}

function chosenBlanks(
  draft: GarmentDraft,
  blanks: AdminBlank[],
  locked: ReadonlySet<string>,
) {
  return blanksOf(blanks, draft.garment).filter(
    (blank) => !locked.has(blank.id) && draft.picked[blank.id] !== false,
  );
}

function heldLock(
  blanks: AdminBlank[],
  held: { blankIds: ReadonlySet<string>; keys: ReadonlySet<string> },
) {
  const locked = new Set<string>();
  const taken = new Set(held.keys);
  for (const blank of blanks) {
    if (held.blankIds.has(blank.id) || taken.has(blankKey(blank.options))) {
      locked.add(blank.id);
      taken.add(blankKey(blank.options));
    }
  }
  return { locked, taken };
}

function claimDraft(
  draft: GarmentDraft,
  blanks: AdminBlank[],
  locked: Set<string>,
  taken: Set<string>,
) {
  for (const blank of chosenBlanks(draft, blanks, locked)) {
    locked.add(blank.id);
    taken.add(blankKey(blank.options));
  }
  for (const blank of blanks) {
    if (taken.has(blankKey(blank.options))) locked.add(blank.id);
  }
}

/**
 * Blanks the product already has, plus blanks an earlier garment row has
 * already ticked for the same colour and size. A later row does not take
 * a combination away from the row above it.
 */
export function lockedBlanks(
  blanks: AdminBlank[],
  drafts: GarmentDraft[],
  held: { blankIds: ReadonlySet<string>; keys: ReadonlySet<string> },
  exceptId?: string,
) {
  const { locked, taken } = heldLock(blanks, held);
  for (const draft of drafts) {
    if (draft.id === exceptId) break;
    claimDraft(draft, blanks, locked, taken);
  }
  return locked;
}

/** Why a locked blank cannot be ticked on this garment row. */
export function blankLockNotes(
  blanks: AdminBlank[],
  drafts: GarmentDraft[],
  held: { blankIds: ReadonlySet<string>; keys: ReadonlySet<string> },
  exceptId?: string,
) {
  const notes: Record<string, string> = {};
  const onProduct = heldLock(blanks, held);
  for (const id of onProduct.locked) notes[id] = "Already added";
  const locked = new Set(onProduct.locked);
  const taken = new Set(onProduct.taken);
  for (const draft of drafts) {
    if (draft.id === exceptId) break;
    claimDraft(draft, blanks, locked, taken);
  }
  for (const id of locked) {
    notes[id] ??= "Same colour and size";
  }
  return notes;
}

/** The generate bodies for every chosen garment, or an error to show. */
export function garmentLinks(
  drafts: GarmentDraft[],
  blanks: AdminBlank[],
  held: { blankIds: ReadonlySet<string>; keys: ReadonlySet<string> },
): { links: GarmentLink[] } | { error: string } {
  const links: GarmentLink[] = [];
  const seen = new Set(held.keys);
  for (const draft of drafts) {
    if (!draft.garment || draft.garment === NO_GARMENT) continue;
    const locked = lockedBlanks(blanks, drafts, held, draft.id);
    const chosen = chosenBlanks(draft, blanks, locked);
    if (chosen.length === 0) {
      return { error: "Choose at least one colour and size" };
    }
    for (const blank of chosen) {
      const key = blankKey(blank.options);
      if (seen.has(key)) {
        return {
          error: "Two chosen blanks use the same colour and size",
        };
      }
      seen.add(key);
    }
    const prices = blankPriceCents(chosen, draft.prices);
    if (!prices) {
      return {
        error: "Give each chosen blank a selling price, like 29 or 29.00",
      };
    }
    links.push({
      garment: draft.garment,
      blank_ids: chosen.map((blank) => blank.id),
      prices,
    });
  }
  return { links };
}

export function GarmentLinks({
  drafts,
  garments,
  blanks,
  held,
  error,
  loading,
  failed,
  emptyHint,
  allowNone,
  onRetry,
  onChange,
}: {
  drafts: GarmentDraft[];
  garments: { garment: string; blank_count: number }[];
  blanks: AdminBlank[];
  held: { blankIds: ReadonlySet<string>; keys: ReadonlySet<string> };
  error?: string;
  loading: boolean;
  failed: boolean;
  emptyHint: string;
  /** Create starts with Not yet. Edit always picks a garment to add. */
  allowNone: boolean;
  onRetry: () => void;
  onChange: (drafts: GarmentDraft[]) => void;
}) {
  const chosen = drafts.filter(
    (draft) => draft.garment && draft.garment !== NO_GARMENT,
  );
  const unfinished = drafts.some(
    (draft) => !draft.garment || draft.garment === NO_GARMENT,
  );
  const canAdd = !unfinished && chosen.length < garments.length;

  function update(id: string, patch: Partial<GarmentDraft>) {
    onChange(
      drafts.map((draft) => (draft.id === id ? { ...draft, ...patch } : draft)),
    );
  }

  if (loading) {
    return <p className="text-sm text-muted-foreground">Loading garments…</p>;
  }
  if (failed) {
    return (
      <p className="text-sm text-muted-foreground">
        The garments couldn&apos;t load.{" "}
        <button type="button" className="underline" onClick={onRetry}>
          Try again
        </button>
      </p>
    );
  }
  if (garments.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyHint}</p>;
  }

  return (
    <div className="space-y-6">
      {drafts.map((draft, index) => {
        const taken = new Set(
          drafts
            .filter((other) => other.id !== draft.id)
            .map((other) => other.garment),
        );
        const items = [
          ...(allowNone && index === 0
            ? [{ value: NO_GARMENT, label: "Not yet" }]
            : []),
          ...garments
            .filter(
              (garment) =>
                garment.garment === draft.garment ||
                !taken.has(garment.garment),
            )
            .map((garment) => ({
              value: garment.garment,
              label: `${garment.garment} (${garment.blank_count})`,
            })),
        ];
        const linked = blanksOf(blanks, draft.garment);
        const locked = lockedBlanks(blanks, drafts, held, draft.id);
        const lockNotes = blankLockNotes(blanks, drafts, held, draft.id);
        const picked = new Set(
          chosenBlanks(draft, blanks, locked).map((blank) => blank.id),
        );
        return (
          <div key={draft.id} className="space-y-4">
            <Field>
              <div className="flex items-center justify-between gap-3">
                <FieldLabel
                  htmlFor={`product-garment-${draft.id}`}
                  className="eyebrow !text-foreground"
                >
                  {index === 0 ? "Garment" : "Another garment"}
                </FieldLabel>
                {drafts.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      onChange(drafts.filter((other) => other.id !== draft.id))
                    }
                  >
                    <XIcon data-icon="inline-start" />
                    Remove
                  </Button>
                )}
              </div>
              <Select
                value={draft.garment || null}
                onValueChange={(value) => {
                  if (!value) return;
                  update(draft.id, {
                    garment: value,
                    prices: {},
                    fill: "",
                    picked: {},
                  });
                }}
                items={items}
              >
                <SelectTrigger
                  id={`product-garment-${draft.id}`}
                  className="h-10 w-full"
                >
                  <SelectValue placeholder="Choose a garment" />
                </SelectTrigger>
                <SelectContent>
                  {items.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {index === 0 && (
                <FieldDescription className="text-xs">
                  Choosing a garment lists its colours and sizes. Tick the ones
                  to add. Each linked variant shares that blank’s stock.
                </FieldDescription>
              )}
            </Field>
            {linked.length > 0 && (
              <BlankPrices
                blanks={linked}
                prices={draft.prices}
                fill={draft.fill}
                error={error}
                picked={picked}
                locked={locked}
                lockNotes={lockNotes}
                onFill={(fill) => update(draft.id, { fill })}
                onPrice={(blankId, value) =>
                  update(draft.id, {
                    prices: { ...draft.prices, [blankId]: value },
                  })
                }
                onPick={(blankId, on) =>
                  update(draft.id, {
                    picked: { ...draft.picked, [blankId]: on },
                  })
                }
                onPickAll={(on) =>
                  update(draft.id, {
                    picked: Object.fromEntries(
                      linked
                        .filter((blank) => !locked.has(blank.id))
                        .map((blank) => [blank.id, on]),
                    ),
                  })
                }
                onUseFill={() => {
                  if (!draft.fill.trim()) return;
                  update(draft.id, {
                    prices: {
                      ...draft.prices,
                      ...Object.fromEntries(
                        chosenBlanks(draft, blanks, locked).map((blank) => [
                          blank.id,
                          draft.fill,
                        ]),
                      ),
                    },
                  });
                }}
              />
            )}
          </div>
        );
      })}
      {canAdd && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange([...drafts, newGarmentDraft("")])}
        >
          <PlusIcon data-icon="inline-start" />
          Add another garment
        </Button>
      )}
      {error &&
        drafts.every(
          (draft) => blanksOf(blanks, draft.garment).length === 0,
        ) && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

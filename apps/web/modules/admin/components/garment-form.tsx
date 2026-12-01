"use client";

import { useState } from "react";
import { CheckIcon } from "@phosphor-icons/react";
import { combinations, GarmentBodySchema, type GarmentBody } from "@repo/types";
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
import { adminSaveGarment } from "@/lib/api/client";
import { getApiError } from "@/lib/api/errors";
import { fromCents, toCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useAdminMutation } from "../hooks/use-admin-mutation";
import { adminKeys } from "../keys";
import { useAdminAttributes } from "../queries";

/** An existing garment to edit: its name, picked values and price. */
export type GarmentDraft = {
  garment: string;
  // option list name → the values it comes in
  picked: Record<string, string[]>;
  price: number | null;
  // its blanks' option values, joined with "|", to tell new ones apart
  existing: string[];
};

/**
 * Makes a garment's blanks in one go, or adds colours and sizes to one:
 * one blank per combination of the values picked. Blanks it already has
 * keep their stock; the price is set on all of them.
 */
export function GarmentDialog({
  open,
  onClose,
  editing,
}: {
  open: boolean;
  onClose: () => void;
  /** An existing garment, to add colours and sizes and set its price. */
  editing?: GarmentDraft | null;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto p-6 sm:max-w-xl">
        {/* Keyed so each opening starts from its garment (or blank). */}
        {open && (
          <GarmentForm
            key={editing?.garment ?? "new"}
            editing={editing ?? null}
            onDone={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function GarmentForm({
  editing,
  onDone,
}: {
  editing: GarmentDraft | null;
  onDone: () => void;
}) {
  const lists = useAdminAttributes();
  const [garment, setGarment] = useState(editing?.garment ?? "");
  const [picked, setPicked] = useState<Record<string, string[]>>(
    editing?.picked ?? {},
  );
  const [price, setPrice] = useState(
    editing?.price ? fromCents(editing.price) : "",
  );
  const [stock, setStock] = useState("");
  const [error, setError] = useState<string | null>(null);

  const save = useAdminMutation({
    mutationFn: async (body: GarmentBody) => {
      const { data } = await adminSaveGarment({ body, throwOnError: true });
      return data.data;
    },
    success: (blanks, b) => `${b.garment}: ${blanks.length} blanks saved`,
    failure: "Couldn't save the garment.",
    quietOnFieldErrors: true,
    invalidate: [adminKeys.blanks(), adminKeys.garments()],
    onSuccess: onDone,
  });

  if (!lists.data) {
    return lists.isError ? (
      <p className="text-sm text-muted-foreground">
        The option lists couldn&apos;t load.
      </p>
    ) : (
      <Skeleton className="h-72" />
    );
  }

  const options = lists.data
    .map((a) => ({
      name: a.name,
      type: a.type,
      values: a.values
        .map((v) => v.value)
        .filter((v) => picked[a.name]?.includes(v)),
    }))
    .filter((o) => o.values.length > 0);
  const combos =
    options.length === 0 ? [] : combinations(options.map((o) => o.values));
  const name = garment.trim() || "Garment";
  const existing = new Set(editing?.existing ?? []);
  const added = combos.filter((c) => !existing.has(c.join("|"))).length;

  function toggle(list: string, value: string) {
    setPicked((p) => {
      const now = p[list] ?? [];
      return {
        ...p,
        [list]: now.includes(value)
          ? now.filter((v) => v !== value)
          : [...now, value],
      };
    });
    setError(null);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = GarmentBodySchema.safeParse({
      garment,
      options,
      price: toCents(price.replace(",", ".")) ?? NaN,
      stock: stock.trim() === "" ? 0 : Number(stock),
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setError(
        issue?.path[0] === "garment"
          ? "Give it a name, like Classic tee."
          : issue?.path[0] === "options"
            ? issue.message.startsWith("At most")
              ? issue.message
              : "Tick at least one colour or size."
            : issue?.path[0] === "price"
              ? "Give a price, like 25.00."
              : "How many you have must be a number from 0 to 10,000.",
      );
      return;
    }
    save.mutate(parsed.data, {
      onError: (err) => {
        const field = getApiError(err)?.errors?.[0];
        if (field) setError(field.message);
      },
    });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <DialogHeader>
        <DialogTitle className="font-serif text-2xl font-normal">
          {editing ? `Edit ${editing.garment}` : "New garment"}
        </DialogTitle>
        <DialogDescription className="text-sm">
          {editing
            ? "Tick any new colours or sizes, or change the price. What's already here keeps its stock count."
            : "The plain piece you print on, like a t-shirt. Tick every colour and size you keep, and we'll list each one so you can track its stock."}
        </DialogDescription>
      </DialogHeader>

      {!editing && (
        <Labelled
          label="What is it called?"
          hint="Like Classic tee or Heavy hoodie."
        >
          <Input
            value={garment}
            onChange={(e) => {
              setGarment(e.target.value);
              setError(null);
            }}
            placeholder="Classic tee"
            maxLength={60}
            autoFocus
            className="h-10"
          />
        </Labelled>
      )}

      {lists.data.length === 0 ? (
        <p className="rounded-panel bg-muted px-4 py-3 text-sm text-muted-foreground">
          First add your colours and sizes under Catalog → Attributes, then come
          back here.
        </p>
      ) : (
        lists.data.map((list) => {
          const chosen = picked[list.name] ?? [];
          const all = chosen.length === list.values.length;
          return (
            <fieldset key={list.id} className="space-y-2.5">
              <div className="flex items-baseline justify-between">
                <legend className="text-sm font-medium">
                  {list.name}
                  {chosen.length > 0 && (
                    <span className="ml-2 font-normal text-muted-foreground tabular-nums">
                      {chosen.length} of {list.values.length}
                    </span>
                  )}
                </legend>
                <button
                  type="button"
                  onClick={() => {
                    setPicked((p) => ({
                      ...p,
                      [list.name]: all ? [] : list.values.map((v) => v.value),
                    }));
                    setError(null);
                  }}
                  className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  {all ? "Clear" : "Select all"}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {list.values.map((v) => {
                  const on = chosen.includes(v.value);
                  return (
                    <button
                      key={v.value}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(list.name, v.value)}
                      className={cn(
                        "inline-flex h-9 items-center gap-2 rounded-control border px-3 text-[0.8125rem] transition-[color,background-color,border-color] duration-150",
                        on
                          ? "border-foreground bg-foreground text-background"
                          : "border-border bg-background hover:border-foreground/40",
                      )}
                    >
                      {v.hex ? (
                        <span
                          aria-hidden
                          className="size-3.5 rounded-full ring-1 ring-foreground/20"
                          style={{ backgroundColor: v.hex }}
                        />
                      ) : (
                        on && <CheckIcon aria-hidden className="size-3.5" />
                      )}
                      {v.value}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          );
        })
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Labelled
          label="Selling price (€)"
          hint="What you charge for one printed. You can change it per product later."
        >
          <Input
            value={price}
            inputMode="decimal"
            onChange={(e) => {
              setPrice(e.target.value.replace(/[^\d.,]/g, ""));
              setError(null);
            }}
            placeholder="25.00"
            className="h-10"
          />
        </Labelled>
        <Labelled
          label={
            editing ? "How many of each new one" : "How many of each you have"
          }
          hint="Per colour and size. Leave 0 and fill in counts later."
        >
          <Input
            value={stock}
            inputMode="numeric"
            onChange={(e) => {
              setStock(e.target.value.replace(/\D/g, "").slice(0, 5));
              setError(null);
            }}
            placeholder="0"
            className="h-10"
          />
        </Labelled>
      </div>

      {combos.length > 0 && (
        <div className="rounded-panel bg-muted/60 px-4 py-3">
          <p className="text-sm">
            {editing ? (
              added > 0 ? (
                <>
                  <strong className="font-medium tabular-nums">{added}</strong>{" "}
                  new colour &amp; size {added === 1 ? "item" : "items"} will be
                  added. The {combos.length - added} already here stay as they
                  are.
                </>
              ) : (
                "Nothing new to add: only the price will change."
              )
            ) : (
              <>
                <strong className="font-medium tabular-nums">
                  {combos.length}
                </strong>{" "}
                colour &amp; size {combos.length === 1 ? "item" : "items"} to
                track
              </>
            )}
          </p>
          <p className="mt-1 truncate text-xs text-muted-foreground">
            For example:{" "}
            {combos
              .slice(0, 3)
              .map((c) => [name, ...c].join(", "))
              .join(" · ")}
            {combos.length > 3 && ` · +${combos.length - 3} more`}
          </p>
        </div>
      )}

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
          disabled={save.isPending}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending || combos.length === 0}>
          {save.isPending
            ? "Saving…"
            : editing
              ? "Save changes"
              : "Create garment"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** A form field: a label above, the control, and a quiet hint below. */
export function Labelled({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && (
        <span className="block text-xs text-muted-foreground">{hint}</span>
      )}
    </label>
  );
}

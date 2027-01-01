"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  fillReturnDays,
  tokenizeReturnDays,
  PRODUCT_COPY_LIMITS,
  ProductCopyBodySchema,
  type ProductCopy,
  type ProductCopyBody,
  type ShippingRule,
} from "@repo/types";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { adminSetProductCopy } from "@/lib/api/client";
import { getApiError, mapFieldErrors } from "@/lib/api/errors";
import { shippingPerk, shippingSentence } from "@/lib/shipping";
import { revalidateStoreSettings } from "../actions";

const same = (a: ProductCopy, b: ProductCopy) =>
  a.shipping_note === b.shipping_note &&
  a.returns_perk === b.returns_perk &&
  a.checkout_perk === b.checkout_perk;

const shownCopy = (copy: ProductCopy, days: number): ProductCopy => ({
  shipping_note: fillReturnDays(copy.shipping_note, days),
  returns_perk: fillReturnDays(copy.returns_perk, days),
  checkout_perk: copy.checkout_perk,
});

const storedCopy = (copy: ProductCopy): ProductCopy => ({
  shipping_note: tokenizeReturnDays(copy.shipping_note),
  returns_perk: tokenizeReturnDays(copy.returns_perk),
  checkout_perk: copy.checkout_perk,
});

/**
 * The shipping and returns text on product pages. The first shipping
 * sentence and perk still follow the delivery price.
 */
export function ProductCopySettings({
  initial,
  shipping,
  returnDays,
}: {
  initial: ProductCopy;
  shipping: ShippingRule;
  returnDays: number;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(() => shownCopy(initial, returnDays));
  const [values, setValues] = useState(() => shownCopy(initial, returnDays));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: async (body: ProductCopyBody) => {
      const { data } = await adminSetProductCopy({
        body,
        throwOnError: true,
      });
      return data.data.product_copy;
    },
    onSuccess: async (copy) => {
      const shown = shownCopy(copy, returnDays);
      setSaved(shown);
      setValues(shown);
      setErrors({});
      toast.success("Product page copy saved");
      await revalidateStoreSettings().catch(() => undefined);
      router.refresh();
    },
    onError: (error) => {
      const api = getApiError(error);
      setErrors(mapFieldErrors(api?.errors));
      toast.error(
        api?.message ?? "Couldn't save the product page copy. Try again.",
      );
    },
  });

  const busy = save.isPending;
  const dirty = !same(values, saved);
  const change = (field: keyof ProductCopy, value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => {
      const rest = { ...e };
      delete rest[field];
      return rest;
    });
  };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const parsed = ProductCopyBodySchema.safeParse(storedCopy(values));
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        next[key] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    save.mutate(parsed.data);
  }

  return (
    <div className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_18rem]">
      <form
        className="overflow-hidden rounded-panel border border-border bg-card"
        onSubmit={submit}
        noValidate
      >
        <fieldset className="space-y-5 p-5 sm:p-6">
          <legend className="sr-only">Product page copy</legend>
          <div>
            <h2 className="text-sm font-medium">Product page copy</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Shoppers see this under Shipping &amp; returns and below Add to
              bag. The first shipping sentence and perk follow the delivery
              price above.
            </p>
          </div>

          <Field data-invalid={Boolean(errors.shipping_note)}>
            <FieldLabel
              htmlFor="product-shipping-note"
              className="text-[0.8125rem]"
            >
              Shipping &amp; returns
            </FieldLabel>
            <Textarea
              id="product-shipping-note"
              value={values.shipping_note}
              maxLength={PRODUCT_COPY_LIMITS.shipping_note}
              onChange={(e) => change("shipping_note", e.target.value)}
              disabled={busy}
              aria-invalid={Boolean(errors.shipping_note) || undefined}
              rows={4}
            />
            {errors.shipping_note ? (
              <FieldError className="animate-rise">
                {errors.shipping_note}
              </FieldError>
            ) : (
              <FieldDescription className="text-xs">
                Added after “{shippingSentence(shipping)}”. A return day count
                here follows the return window above.
              </FieldDescription>
            )}
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field data-invalid={Boolean(errors.returns_perk)}>
              <FieldLabel
                htmlFor="product-returns-perk"
                className="text-[0.8125rem]"
              >
                Returns line
              </FieldLabel>
              <Input
                id="product-returns-perk"
                value={values.returns_perk}
                maxLength={PRODUCT_COPY_LIMITS.returns_perk}
                onChange={(e) => change("returns_perk", e.target.value)}
                disabled={busy}
                aria-invalid={Boolean(errors.returns_perk) || undefined}
                className="h-10"
              />
              {errors.returns_perk ? (
                <FieldError className="animate-rise">
                  {errors.returns_perk}
                </FieldError>
              ) : (
                <FieldDescription className="text-xs">
                  The day count follows the return window above.
                </FieldDescription>
              )}
            </Field>

            <Field data-invalid={Boolean(errors.checkout_perk)}>
              <FieldLabel
                htmlFor="product-checkout-perk"
                className="text-[0.8125rem]"
              >
                Checkout line
              </FieldLabel>
              <Input
                id="product-checkout-perk"
                value={values.checkout_perk}
                maxLength={PRODUCT_COPY_LIMITS.checkout_perk}
                onChange={(e) => change("checkout_perk", e.target.value)}
                disabled={busy}
                aria-invalid={Boolean(errors.checkout_perk) || undefined}
                className="h-10"
              />
              {errors.checkout_perk && (
                <FieldError className="animate-rise">
                  {errors.checkout_perk}
                </FieldError>
              )}
            </Field>
          </div>
        </fieldset>

        <footer className="flex flex-wrap items-center justify-end gap-3 border-t border-border bg-surface/40 px-5 py-4">
          {dirty && (
            <p className="mr-auto text-xs text-muted-foreground" role="status">
              Unsaved changes
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={busy || !dirty}
            onClick={() => {
              setValues(saved);
              setErrors({});
            }}
          >
            Discard
          </Button>
          <Button type="submit" disabled={busy || !dirty}>
            {busy ? "Saving…" : "Save copy"}
          </Button>
        </footer>
      </form>

      <aside className="2xl:self-start">
        <div className="overflow-hidden rounded-panel border border-border bg-card">
          <p className="eyebrow border-b border-border px-5 py-3">
            Shoppers see
          </p>
          <div className="space-y-3 p-5 text-[0.8125rem] leading-relaxed">
            <p className="text-muted-foreground">
              {shippingSentence(shipping)}{" "}
              {fillReturnDays(values.shipping_note.trim(), returnDays)}
            </p>
            <ul className="space-y-1.5">
              <li>{shippingPerk(shipping)}</li>
              <li>
                {fillReturnDays(
                  values.returns_perk.trim() || "Returns line",
                  returnDays,
                )}
              </li>
              <li>{values.checkout_perk.trim() || "Checkout line"}</li>
            </ul>
          </div>
        </div>
      </aside>
    </div>
  );
}

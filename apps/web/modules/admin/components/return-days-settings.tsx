"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { RETURN_DAYS_LIMITS, ReturnDaysBodySchema } from "@repo/types";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { adminSetReturnDays } from "@/lib/api/client";
import { getApiError, mapFieldErrors } from "@/lib/api/errors";
import { revalidateStoreSettings } from "../actions";

/**
 * How many days after delivery a plain tee can be returned. The returns
 * page, Google's product data, and any product copy or banner that
 * contains {days} follow this number.
 */
export function ReturnDaysSettings({ initial }: { initial: number }) {
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [value, setValue] = useState(String(initial));
  const [error, setError] = useState<string | null>(null);

  const parsed = ReturnDaysBodySchema.safeParse({
    return_days: value === "" ? Number.NaN : Number(value),
  });
  const days = parsed.success ? parsed.data.return_days : null;
  const dirty = days === null || days !== saved;

  const save = useMutation({
    mutationFn: async (return_days: number) => {
      const { data } = await adminSetReturnDays({
        body: { return_days },
        throwOnError: true,
      });
      return data.data.return_days;
    },
    onSuccess: async (next) => {
      setSaved(next);
      setValue(String(next));
      setError(null);
      toast.success("Return window saved");
      await revalidateStoreSettings().catch(() => undefined);
      router.refresh();
    },
    onError: (err) => {
      const api = getApiError(err);
      setError(mapFieldErrors(api?.errors).return_days ?? null);
      toast.error(
        api?.message ?? "Couldn't save the return window. Try again.",
      );
    },
  });

  const busy = save.isPending;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const result = ReturnDaysBodySchema.safeParse({
      return_days: value === "" ? Number.NaN : Number(value),
    });
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? "Enter a number of days");
      return;
    }
    setError(null);
    save.mutate(result.data.return_days);
  }

  return (
    <div className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_18rem]">
      <form
        className="overflow-hidden rounded-panel border border-border bg-card"
        onSubmit={submit}
        noValidate
      >
        <fieldset className="p-5 sm:p-6">
          <legend className="sr-only">Returns</legend>
          <div>
            <h2 className="text-sm font-medium">Returns</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              How long a shopper has to return a plain tee, counted from
              delivery. Custom prints stay excluded.
            </p>
          </div>
          <Field data-invalid={Boolean(error)} className="mt-5 max-w-xs">
            <FieldLabel htmlFor="return-days" className="text-[0.8125rem]">
              Return window (days)
            </FieldLabel>
            <Input
              id="return-days"
              inputMode="numeric"
              value={value}
              onChange={(e) => {
                setValue(e.target.value.replace(/\D/g, "").slice(0, 3));
                setError(null);
              }}
              disabled={busy}
              aria-invalid={Boolean(error) || undefined}
              className="h-10"
            />
            {error ? (
              <FieldError className="animate-rise">{error}</FieldError>
            ) : (
              <FieldDescription className="text-xs">
                1 to {RETURN_DAYS_LIMITS.max} days. Product pages, the returns
                policy and the top banner follow this number.
              </FieldDescription>
            )}
          </Field>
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
              setValue(String(saved));
              setError(null);
            }}
          >
            Discard
          </Button>
          <Button type="submit" disabled={busy || !dirty}>
            {busy ? "Saving…" : "Save returns"}
          </Button>
        </footer>
      </form>

      <aside className="2xl:self-start">
        <div className="overflow-hidden rounded-panel border border-border bg-card">
          <p className="eyebrow border-b border-border px-5 py-3">
            Shoppers see
          </p>
          <div className="space-y-3 p-5 text-[0.8125rem] leading-relaxed">
            <p className="font-medium">
              {days === null ? saved : days} days to return
            </p>
            <p className="text-muted-foreground">
              On the returns policy, product pages and the top banner.
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}

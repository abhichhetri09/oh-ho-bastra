"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PlusIcon, TrashIcon } from "@phosphor-icons/react";
import {
  MAX_LINE_QUANTITY,
  OrderEditBodySchema,
  SHIPPING_COUNTRIES,
  type AdminOrderDetail,
  type AdminVariant,
  type Country,
  type OrderEditBody,
} from "@repo/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { adminEditOrder } from "@/lib/api/client";
import { getApiError } from "@/lib/api/errors";
import { formatPrice } from "@/lib/money";
import {
  AddressForm,
  type AddressValues,
} from "@/modules/checkout/components/address-form";
import { optionSummary } from "@/modules/cart/lib/cart-math";
import { orderLabel } from "@/modules/checkout/lib/orders";
import { useAdminMutation } from "../hooks/use-admin-mutation";
import { adminKeys } from "../keys";
import { useAdminSearch, useAdminVariants } from "../queries";

const countries = new Set<string>(SHIPPING_COUNTRIES);

type DraftLine = {
  key: string;
  id?: string;
  productId: string | null;
  productName: string;
  variantId: string;
  quantity: number;
  unitPrice: number;
};

function addressOf(order: AdminOrderDetail): AddressValues {
  const a = order.shipping_address;
  return {
    full_name: a.full_name,
    phone: a.phone,
    line1: a.line1,
    line2: a.line2,
    city: a.city,
    region: a.region,
    postal_code: a.postal_code,
    country: countries.has(a.country) ? (a.country as Country) : "FI",
  };
}

function linesOf(order: AdminOrderDetail): DraftLine[] {
  return order.items.flatMap((item) =>
    item.variant_id
      ? [
          {
            key: item.id,
            id: item.id,
            productId: item.product_id,
            productName: item.product_name,
            variantId: item.variant_id,
            quantity: item.quantity,
            unitPrice: item.unit_price,
          },
        ]
      : [],
  );
}

function variantPrice(variant: AdminVariant) {
  const offerLive =
    variant.offer_price !== null &&
    (variant.offer_expires_at === null ||
      new Date(variant.offer_expires_at).getTime() > Date.now());
  return offerLive ? variant.offer_price! : variant.selling_price;
}

function variantLabel(variant: AdminVariant) {
  const options = optionSummary(variant);
  return options || variant.sku || "Default";
}

/** A paid order that hasn't shipped and has no refund can change its lines. */
export function canEditOrderItems(order: AdminOrderDetail) {
  return (
    order.status === "paid" &&
    order.shipped_at === null &&
    order.refunded_total === 0
  );
}

/** Changes the order's email, address, and — before it ships — its lines. */
export function OrderEditDialog({
  order,
  open,
  onOpenChange,
}: {
  order: AdminOrderDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto p-6 sm:max-w-lg">
        {open && (
          <OrderEditForm
            key={order.updated_at}
            order={order}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function OrderEditForm({
  order,
  onDone,
}: {
  order: AdminOrderDetail;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const editItems = canEditOrderItems(order);
  const dropped = order.items.filter((item) => item.variant_id === null).length;
  const [email, setEmail] = useState(order.email);
  const [address, setAddress] = useState(() => addressOf(order));
  const [lines, setLines] = useState(() => linesOf(order));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useAdminMutation({
    mutationFn: async (body: OrderEditBody) => {
      const { data } = await adminEditOrder({
        path: { number: order.number },
        body,
        throwOnError: true,
      });
      return data.data;
    },
    success: "Order updated",
    failure: "Couldn't update the order.",
    quietOnFieldErrors: true,
    invalidate: [
      adminKeys.orders(),
      adminKeys.customers(),
      adminKeys.inventory(),
      adminKeys.products(),
      adminKeys.stats(),
      adminKeys.counts(),
    ],
    onSuccess: (updated) => {
      queryClient.setQueryData(adminKeys.order(order.number), updated);
      onDone();
    },
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (editItems && lines.length === 0) {
      setErrors({ items: "Keep at least one item on the order" });
      return;
    }
    if (editItems && lines.some((line) => !line.variantId)) {
      setErrors({ items: "Choose a variant for each item" });
      return;
    }
    const parsed = OrderEditBodySchema.safeParse({
      email,
      shipping_address: address,
      ...(editItems
        ? {
            items: lines.map((line) => ({
              ...(line.id ? { id: line.id } : {}),
              variant_id: line.variantId,
              quantity: line.quantity,
            })),
          }
        : {}),
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key =
          issue.path[0] === "shipping_address"
            ? String(issue.path[1] ?? "shipping_address")
            : issue.path[0] === "items"
              ? "items"
              : String(issue.path[0] ?? "email");
        next[key] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    save.mutate(parsed.data, {
      onError: (err) => {
        const fields = getApiError(err)?.errors ?? [];
        if (fields.length === 0) return;
        const next: Record<string, string> = {};
        for (const field of fields) {
          if (!field.field) continue;
          const key = field.field.startsWith("shipping_address.")
            ? field.field.slice("shipping_address.".length)
            : field.field;
          next[key] = field.message;
        }
        setErrors(next);
      },
    });
  }

  const subtotal = lines.reduce(
    (sum, line) => sum + line.unitPrice * line.quantity,
    0,
  );

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <DialogHeader>
        <DialogTitle className="font-serif text-2xl font-normal">
          Edit {orderLabel(order.number)}
        </DialogTitle>
        <DialogDescription className="text-sm">
          {editItems
            ? "Change the email, the shipping address, or the items. The amount already paid stays; refund or collect any difference separately. Shipping and any discount stay as charged."
            : "Change the email or the shipping address. Items can be changed only while the order is paid and not yet shipped."}
        </DialogDescription>
      </DialogHeader>

      {editItems && (
        <div className="space-y-3">
          <p className="eyebrow text-foreground">Items</p>
          {dropped > 0 && (
            <p className="text-xs text-muted-foreground">
              {dropped === 1 ? "One line's" : `${dropped} lines'`} variant was
              deleted, so {dropped === 1 ? "it is" : "they are"} left off. Add a
              replacement if it should still ship.
            </p>
          )}
          <ul className="space-y-3">
            {lines.map((line, index) => (
              <li key={line.key}>
                <LineEditor
                  line={line}
                  canRemove={lines.length > 1}
                  onChange={(next) =>
                    setLines((current) =>
                      current.map((item, i) => (i === index ? next : item)),
                    )
                  }
                  onRemove={() =>
                    setLines((current) => current.filter((_, i) => i !== index))
                  }
                />
              </li>
            ))}
          </ul>
          <AddLine
            onAdd={(line) => setLines((current) => [...current, line])}
          />
          <p className="text-right text-xs text-muted-foreground tabular-nums">
            Items {formatPrice(subtotal)}
          </p>
          <FieldError>{errors.items}</FieldError>
        </div>
      )}

      <Field data-invalid={Boolean(errors.email)}>
        <FieldLabel htmlFor="order-email" className="eyebrow !text-foreground">
          Email
        </FieldLabel>
        <Input
          id="order-email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setErrors((prev) => ({ ...prev, email: "" }));
          }}
          aria-invalid={Boolean(errors.email)}
        />
        <FieldError>{errors.email}</FieldError>
      </Field>

      <AddressForm
        values={address}
        errors={errors}
        onChange={(field, value) => {
          setAddress((current) => ({ ...current, [field]: value }));
          setErrors((prev) => ({ ...prev, [field]: "" }));
        }}
      />

      <DialogFooter className="gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={onDone}
          disabled={save.isPending}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save changes"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function LineEditor({
  line,
  canRemove,
  onChange,
  onRemove,
}: {
  line: DraftLine;
  canRemove: boolean;
  onChange: (line: DraftLine) => void;
  onRemove: () => void;
}) {
  const variants = useAdminVariants(line.productId ?? "");
  const choices = (variants.data ?? []).filter(
    (variant) => variant.is_active || variant.id === line.variantId,
  );
  const items = choices.map((variant) => ({
    value: variant.id,
    label: `${variantLabel(variant)} · ${formatPrice(variantPrice(variant))}`,
  }));

  return (
    <div className="space-y-2 rounded-panel border border-border p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium">{line.productName}</p>
        {canRemove && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onRemove}
            aria-label={`Remove ${line.productName}`}
          >
            <TrashIcon />
          </Button>
        )}
      </div>
      {line.productId ? (
        <Select
          value={line.variantId}
          onValueChange={(value) => {
            if (!value) return;
            const variant = choices.find((item) => item.id === value);
            onChange({
              ...line,
              variantId: value,
              unitPrice:
                value === line.variantId || !variant
                  ? line.unitPrice
                  : variantPrice(variant),
            });
          }}
          items={items}
        >
          <SelectTrigger className="h-10 w-full" aria-label="Variant">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <p className="text-xs text-muted-foreground">
          This product was deleted. Remove the line or add a replacement.
        </p>
      )}
      <Field>
        <FieldLabel htmlFor={`qty-${line.key}`}>Quantity</FieldLabel>
        <Input
          id={`qty-${line.key}`}
          type="number"
          min={1}
          max={MAX_LINE_QUANTITY}
          value={line.quantity}
          onChange={(e) =>
            onChange({
              ...line,
              quantity: Number(e.target.value),
            })
          }
        />
      </Field>
    </div>
  );
}

function AddLine({ onAdd }: { onAdd: (line: DraftLine) => void }) {
  const [q, setQ] = useState("");
  const search = useAdminSearch(useDebouncedValue(q.trim(), 200));
  const [product, setProduct] = useState<{ id: string; name: string } | null>(
    null,
  );
  const variants = useAdminVariants(product?.id ?? "");
  const active = (variants.data ?? []).filter((variant) => variant.is_active);

  if (product) {
    const items = active.map((variant) => ({
      value: variant.id,
      label: `${variantLabel(variant)} · ${formatPrice(variantPrice(variant))}`,
    }));
    return (
      <div className="space-y-2 rounded-panel border border-dashed border-border p-3">
        <p className="text-sm font-medium">{product.name}</p>
        <Select
          value=""
          onValueChange={(value) => {
            const variant = active.find((item) => item.id === value);
            if (!variant) return;
            onAdd({
              key: `new-${variant.id}-${Date.now()}`,
              productId: product.id,
              productName: product.name,
              variantId: variant.id,
              quantity: 1,
              unitPrice: variantPrice(variant),
            });
            setProduct(null);
            setQ("");
          }}
          items={items}
        >
          <SelectTrigger className="h-10 w-full" aria-label="Variant to add">
            <SelectValue placeholder="Choose a variant" />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => setProduct(null)}
        >
          Back
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <Field>
        <FieldLabel htmlFor="add-order-item">Add an item</FieldLabel>
        <Input
          id="add-order-item"
          value={q}
          placeholder="Search products"
          onChange={(e) => setQ(e.target.value)}
        />
      </Field>
      {q.trim() !== "" && (
        <ul className="divide-y divide-border rounded-panel border border-border">
          {(search.data?.products ?? []).map((hit) => (
            <li key={hit.id}>
              <button
                type="button"
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                onClick={() => setProduct({ id: hit.id, name: hit.name })}
              >
                <PlusIcon className="size-3.5" />
                {hit.name}
              </button>
            </li>
          ))}
          {search.isSuccess && search.data.products.length === 0 && (
            <li className="px-3 py-2 text-xs text-muted-foreground">
              No products match.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { PlusIcon, XIcon } from "@phosphor-icons/react";
import { ProductBodySchema, type Product, type ProductBody } from "@repo/types";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  adminCreateProduct,
  adminGenerateVariants,
  adminUpdateProduct,
} from "@/lib/api/client";
import { getApiError, mapFieldErrors } from "@/lib/api/errors";
import { friendlyFieldErrors, withoutErrors } from "@/lib/forms";
import { useAdminMutation } from "../hooks/use-admin-mutation";
import { adminKeys } from "../keys";
import { categoryPath, orderTree } from "../lib/categories";
import type { StoredImage } from "../lib/upload";
import {
  useAdminBlanks,
  useAdminGarments,
  useAdminVariants,
  useCategoryTree,
} from "../queries";
import { CategoryDialog, type Editing } from "./category-manager";
import {
  garmentLinks,
  GarmentLinks,
  newGarmentDraft,
  NO_GARMENT,
  type GarmentDraft,
  type GarmentLink,
} from "./garment-links";
import { ImageManager } from "./image-manager";
import { Panel } from "./panel";

const MAX_FEATURES = 7;

type Values = {
  name: string;
  description: string;
  category_id: string;
  features: string[];
  is_active: boolean;
  is_featured: boolean;
};

const labels: Record<string, string> = {
  name: "a name",
  description: "a description",
  category_id: "a category",
  images: "at least one image",
};

function valuesOf(product: Product | undefined): Values {
  return {
    name: product?.name ?? "",
    description: product?.description ?? "",
    category_id: product?.category_id ?? "",
    features: product?.features ?? [],
    is_active: product?.is_active ?? true,
    is_featured: product?.is_featured ?? false,
  };
}

function imagesOf(product: Product | undefined): StoredImage[] {
  return (product?.images ?? []).map((url, i) => ({
    url,
    public_id: product?.image_public_ids[i] ?? "",
  }));
}

function bodyOf(values: Values, images: StoredImage[]): ProductBody {
  return {
    ...values,
    features: values.features.map((f) => f.trim()).filter(Boolean),
    images: images.map((i) => i.url),
    image_public_ids: images.map((i) => i.public_id),
  };
}

type SaveResult = {
  product: Product;
  created: number;
  linkFailed: boolean;
};

/**
 * Creates a product or edits one. Every field is sent on save (the API's
 * PUT replaces the product). A product can name the garments it is
 * printed on: Create, or Add variants, then adds one variant per chosen blank.
 * Until it has a default variant the store doesn't list it.
 */
export function ProductForm({
  product,
  onCreated,
}: {
  product?: Product;
  /** Called after a new product is saved. The new-product page uses this to show its variants. */
  onCreated?: (product: Product) => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const tree = useCategoryTree();
  const garments = useAdminGarments();
  const blanks = useAdminBlanks();
  const variants = useAdminVariants(product?.id ?? "");
  const [values, setValues] = useState(() => valuesOf(product));
  const [images, setImages] = useState(() => imagesOf(product));
  const [drafts, setDrafts] = useState<GarmentDraft[]>(() => [
    newGarmentDraft(product ? "" : NO_GARMENT),
  ]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [saved, setSaved] = useState(() =>
    JSON.stringify(bodyOf(valuesOf(product), imagesOf(product))),
  );

  const body = bodyOf(values, images);
  const dirty = JSON.stringify(body) !== saved;

  // Leaving with unsaved edits asks first (reloads and closing the tab).
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const nodes = useMemo(() => tree.data ?? [], [tree.data]);
  const [newCategory, setNewCategory] = useState<Editing | null>(null);
  const categories = useMemo(() => {
    return orderTree(nodes).map((c) => ({
      value: c.id,
      label: categoryPath(nodes, c.id),
      name: c.name,
      depth: c.depth,
    }));
  }, [nodes]);

  const garmentList = garments.data ?? [];
  const held = useMemo(() => {
    const blankIds = new Set(
      (variants.data ?? [])
        .map((variant) => variant.blank_id)
        .filter((id): id is string => id != null),
    );
    const keys = new Set(
      (variants.data ?? []).map((variant) => variant.option_combination_key),
    );
    return { blankIds, keys };
  }, [variants.data]);
  const linking =
    !product &&
    drafts.some((draft) => draft.garment && draft.garment !== NO_GARMENT);

  const save = useAdminMutation({
    mutationFn: async (next: {
      body: ProductBody;
      links: GarmentLink[] | null;
    }): Promise<SaveResult> => {
      const { data } = product
        ? await adminUpdateProduct({
            path: { productID: product.id },
            body: next.body,
            throwOnError: true,
          })
        : await adminCreateProduct({ body: next.body, throwOnError: true });
      const saved = data.data;
      if (!next.links?.length) {
        return { product: saved, created: 0, linkFailed: false };
      }
      try {
        let created = 0;
        for (const link of next.links) {
          const generated = await adminGenerateVariants({
            path: { productID: saved.id },
            body: link,
            throwOnError: true,
          });
          created += generated.data.data.created;
        }
        return { product: saved, created, linkFailed: false };
      } catch {
        // The product is already saved. Leave it so the variants can be
        // added from its page instead of creating a second product.
        return { product: saved, created: 0, linkFailed: true };
      }
    },
    quietOnFieldErrors: true,
    failure: "Couldn't save the product.",
    success: (result) => {
      if (product) return "Product saved";
      if (result.linkFailed) return undefined;
      if (result.created > 0) {
        return `Product created with ${result.created} variant${
          result.created === 1 ? "" : "s"
        }`;
      }
      return "Product created. Now add its variants.";
    },
    invalidate: [
      adminKeys.products(),
      adminKeys.stats(),
      adminKeys.inventory(),
      adminKeys.counts(),
      adminKeys.blanks(),
      ...(product ? [adminKeys.variants(product.id)] : []),
    ],
    onSuccess: (result) => {
      const saved = result.product;
      setSaved(JSON.stringify(bodyOf(valuesOf(saved), imagesOf(saved))));
      queryClient.setQueryData(adminKeys.product(saved.id), saved);
      if (result.linkFailed) {
        toast.error(
          "The product was saved, but its blanks couldn't be linked. Add them from the variants below.",
        );
      }
      if (!product) {
        if (onCreated) onCreated(saved);
        else router.replace(`/admin/products/${saved.id}#variants`);
      }
    },
  });

  const addGarments = useAdminMutation({
    mutationFn: async (links: GarmentLink[]) => {
      if (!product) return 0;
      let created = 0;
      for (const link of links) {
        const { data } = await adminGenerateVariants({
          path: { productID: product.id },
          body: link,
          throwOnError: true,
        });
        created += data.data.created;
      }
      return created;
    },
    success: (created) =>
      created === 0
        ? "Those blanks are already on the product"
        : `${created} variant${created === 1 ? "" : "s"} added`,
    failure: "Couldn't add the variants.",
    quietOnFieldErrors: true,
    invalidate: product
      ? [
          adminKeys.variants(product.id),
          adminKeys.products(),
          adminKeys.blanks(),
          adminKeys.inventory(),
          adminKeys.stats(),
          adminKeys.counts(),
        ]
      : [],
    onSuccess: () => {
      setDrafts([newGarmentDraft("")]);
      setErrors((e) => withoutErrors(e, "prices"));
    },
  });

  function addSelectedGarments() {
    const linked = garmentLinks(drafts, blanks.data ?? [], held);
    if ("error" in linked) {
      setErrors((e) => ({ ...e, prices: linked.error }));
      return;
    }
    if (linked.links.length === 0) {
      setErrors((e) => ({ ...e, prices: "Choose a garment" }));
      return;
    }
    setErrors((e) => withoutErrors(e, "prices"));
    addGarments.mutate(linked.links, {
      onError: (error) => {
        const field = getApiError(error)?.errors?.[0];
        if (field) setErrors((e) => ({ ...e, prices: field.message }));
      },
    });
  }

  function set<K extends keyof Values>(field: K, value: Values[K]) {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => withoutErrors(e, field));
  }

  function setFeature(i: number, value: string) {
    setValues((v) => ({
      ...v,
      features: v.features.map((f, j) => (j === i ? value : f)),
    }));
    setErrors((e) => withoutErrors(e, `features.${i}`));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = ProductBodySchema.safeParse(body);
    const local: Record<string, string> = {};
    const linked = linking
      ? garmentLinks(drafts, blanks.data ?? [], held)
      : { links: [] as GarmentLink[] };
    if ("error" in linked) local.prices = linked.error;
    if (!parsed.success) {
      setErrors({ ...friendlyFieldErrors(parsed.error, labels), ...local });
      return;
    }
    if (Object.keys(local).length > 0) {
      setErrors(local);
      return;
    }
    setErrors({});
    save.mutate(
      {
        body: parsed.data,
        links: linking && "links" in linked ? linked.links : null,
      },
      {
        onError: (error) =>
          setErrors(mapFieldErrors(getApiError(error)?.errors)),
      },
    );
  }

  const imageError = errors.images ?? errors.image_public_ids;

  return (
    <form
      onSubmit={submit}
      noValidate
      className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start"
    >
      <div className="space-y-6">
        <Panel title="Details">
          <div className="space-y-5">
            <Field data-invalid={Boolean(errors.name)}>
              <FieldLabel
                htmlFor="product-name"
                className="eyebrow !text-foreground"
              >
                Name
              </FieldLabel>
              <Input
                id="product-name"
                value={values.name}
                onChange={(e) => set("name", e.target.value)}
                maxLength={50}
                aria-invalid={Boolean(errors.name)}
              />
              <FieldError key={errors.name} className="animate-rise">
                {errors.name}
              </FieldError>
            </Field>
            <Field data-invalid={Boolean(errors.description)}>
              <FieldLabel
                htmlFor="product-description"
                className="eyebrow !text-foreground"
              >
                Description
              </FieldLabel>
              <Textarea
                id="product-description"
                value={values.description}
                onChange={(e) => set("description", e.target.value)}
                maxLength={5000}
                rows={6}
                aria-invalid={Boolean(errors.description)}
              />
              <FieldError key={errors.description} className="animate-rise">
                {errors.description}
              </FieldError>
            </Field>
          </div>
        </Panel>

        <Panel title="Images" hint={`${images.length} of 5`}>
          <ImageManager
            images={images}
            onChange={(update) => {
              setImages(update);
              setErrors((e) => withoutErrors(e, "images", "image_public_ids"));
            }}
            invalid={Boolean(imageError)}
            onUploadingChange={setUploading}
            label={values.name || "Product image"}
          />
          {imageError && (
            <p className="animate-rise mt-3 text-xs text-destructive">
              {imageError}
            </p>
          )}
        </Panel>

        <Panel
          title="Features"
          hint={`${values.features.length} of ${MAX_FEATURES}`}
        >
          <div className="space-y-2">
            {values.features.map((feature, i) => (
              <Field key={i} data-invalid={Boolean(errors[`features.${i}`])}>
                <div className="flex gap-2">
                  <Input
                    value={feature}
                    onChange={(e) => setFeature(i, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (values.features.length < MAX_FEATURES) {
                          set("features", [...values.features, ""]);
                        }
                      }
                    }}
                    maxLength={100}
                    aria-label={`Feature ${i + 1}`}
                    aria-invalid={Boolean(errors[`features.${i}`])}
                    autoFocus={
                      i === values.features.length - 1 && feature === ""
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() =>
                      set(
                        "features",
                        values.features.filter((_, j) => j !== i),
                      )
                    }
                    aria-label={`Remove feature ${i + 1}`}
                  >
                    <XIcon />
                  </Button>
                </div>
                <FieldError>{errors[`features.${i}`]}</FieldError>
              </Field>
            ))}
            {values.features.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Short points shown under the description, such as &ldquo;100%
                organic linen&rdquo;.
              </p>
            )}
            {values.features.length < MAX_FEATURES && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => set("features", [...values.features, ""])}
              >
                <PlusIcon data-icon="inline-start" />
                Add feature
              </Button>
            )}
          </div>
        </Panel>

        <Panel title="Printed on">
          <div className="space-y-5">
            <GarmentLinks
              drafts={drafts}
              garments={garmentList}
              blanks={blanks.data ?? []}
              held={held}
              error={errors.prices}
              loading={garments.isPending || blanks.isPending}
              failed={garments.isError || blanks.isError}
              emptyHint={
                product
                  ? "No garments yet. Add one under Catalog → Blanks."
                  : "No garments yet. Add one under Catalog → Blanks, or create the product and add variants later."
              }
              allowNone={!product}
              onRetry={() => {
                void garments.refetch();
                void blanks.refetch();
              }}
              onChange={(next) => {
                setDrafts(next);
                setErrors((e) => withoutErrors(e, "prices"));
              }}
            />
            {product && (
              <Button
                type="button"
                variant="outline"
                disabled={addGarments.isPending}
                onClick={addSelectedGarments}
              >
                {addGarments.isPending ? "Adding…" : "Add variants"}
              </Button>
            )}
          </div>
        </Panel>
      </div>

      <div className="space-y-6 xl:sticky xl:top-24">
        <Panel title="Organisation">
          <Field data-invalid={Boolean(errors.category_id)}>
            <FieldLabel
              htmlFor="product-category"
              className="eyebrow !text-foreground"
            >
              Category
            </FieldLabel>
            <Select
              value={values.category_id || null}
              onValueChange={(value) => value && set("category_id", value)}
              items={categories}
            >
              <SelectTrigger
                id="product-category"
                className="h-10 w-full"
                aria-invalid={Boolean(errors.category_id)}
              >
                <SelectValue placeholder="Choose a category" />
              </SelectTrigger>
              <SelectContent>
                {categories.map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    <span style={{ paddingLeft: `${c.depth}rem` }}>
                      {c.name}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError key={errors.category_id} className="animate-rise">
              {errors.category_id}
            </FieldError>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-fit"
              onClick={() => setNewCategory({ mode: "create", parentId: null })}
            >
              <PlusIcon />
              New category
            </Button>
          </Field>
          <CategoryDialog
            nodes={nodes}
            editing={newCategory}
            onClose={() => setNewCategory(null)}
            onCreated={(id) => set("category_id", id)}
          />
        </Panel>

        <Panel title="Visibility">
          <div className="space-y-5">
            <ToggleField
              id="product-active"
              label="Active"
              description="Shown in the store and can be bought."
              checked={values.is_active}
              onChange={(checked) => set("is_active", checked)}
            />
            <ToggleField
              id="product-featured"
              label="Featured"
              description="Picked for the home page."
              checked={values.is_featured}
              onChange={(checked) => set("is_featured", checked)}
            />
          </div>
        </Panel>

        <div className="sticky bottom-0 -mx-4 border-t border-border bg-background/90 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 xl:static xl:mx-0 xl:border-0 xl:bg-transparent xl:p-0 xl:backdrop-blur-none">
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={
              save.isPending || uploading || (Boolean(product) && !dirty)
            }
          >
            {save.isPending
              ? "Saving…"
              : uploading
                ? "Uploading…"
                : product
                  ? dirty
                    ? "Save changes"
                    : "Saved"
                  : "Create product"}
          </Button>
        </div>
      </div>
    </form>
  );
}

export function ToggleField({
  id,
  label,
  description,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Field
      orientation="horizontal"
      className="items-start justify-between gap-4"
    >
      <div className="space-y-1">
        <FieldLabel htmlFor={id} className="text-[0.8125rem]">
          {label}
        </FieldLabel>
        <FieldDescription className="text-xs">{description}</FieldDescription>
      </div>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={(next) => onChange(next)}
        className="mt-0.5"
      />
    </Field>
  );
}

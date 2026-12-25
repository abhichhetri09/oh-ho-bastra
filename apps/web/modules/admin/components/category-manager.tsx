"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  DotsThreeIcon,
  EyeIcon,
  EyeSlashIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  TreeStructureIcon,
} from "@phosphor-icons/react";
import { CategoryBodySchema, type CategoryNode } from "@repo/types";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  adminCreateCategory,
  adminDeleteCategory,
  adminUpdateCategory,
} from "@/lib/api/client";
import { getApiError, mapFieldErrors } from "@/lib/api/errors";
import { listCategoryProducts } from "@/lib/api/client";
import { friendlyFieldErrors } from "@/lib/forms";
import { useAdminMutation } from "../hooks/use-admin-mutation";
import { categoryPath, orderTree, subtreeIds } from "../lib/categories";
import { useCategoryTree } from "../queries";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";

const ROOT = "root";

export type Editing =
  | { mode: "create"; parentId: string | null }
  | { mode: "edit"; category: CategoryNode };

/** The category tree: add, rename, move, show or hide in the shop menu, delete. */
export function CategoryManager() {
  const tree = useCategoryTree();
  const nodes = useMemo(() => tree.data ?? [], [tree.data]);
  const ordered = useMemo(() => orderTree(nodes), [nodes]);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<CategoryNode | null>(null);

  const remove = useAdminMutation({
    mutationFn: async (category: CategoryNode) => {
      await adminDeleteCategory({
        path: { id: category.id },
        throwOnError: true,
      });
    },
    success: (_, c) => `${c.name} was deleted`,
    failure: "Couldn't delete the category.",
    onSuccess: () => setDeleting(null),
  });

  const visibility = useAdminMutation({
    mutationFn: async (category: CategoryNode) => {
      await adminUpdateCategory({
        path: { id: category.id },
        body: {
          name: category.name,
          ...(category.parent_id ? { parent_id: category.parent_id } : {}),
          show_in_nav: !category.show_in_nav,
        },
        throwOnError: true,
      });
    },
    success: (_, c) =>
      c.show_in_nav
        ? `${c.name} is hidden from the shop menu`
        : `${c.name} is in the shop menu`,
    failure: "Couldn't change whether the category shows in the menu.",
  });

  const childCount = (id: string) =>
    nodes.filter((n) => n.parent_id === id).length;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {tree.isSuccess &&
            `${nodes.length} ${nodes.length === 1 ? "category" : "categories"}`}
        </p>
        <Button onClick={() => setEditing({ mode: "create", parentId: null })}>
          <PlusIcon data-icon="inline-start" />
          Add category
        </Button>
      </div>

      <div className="overflow-hidden rounded-panel border border-border bg-card">
        {tree.isPending ? (
          <div className="space-y-2 p-5">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-10" />
            ))}
          </div>
        ) : tree.isError ? (
          <div className="p-8 text-sm text-muted-foreground">
            The categories couldn&apos;t load.{" "}
            <button
              type="button"
              className="underline"
              onClick={() => tree.refetch()}
            >
              Try again
            </button>
          </div>
        ) : ordered.length === 0 ? (
          <div className="px-5 py-16 text-center">
            <TreeStructureIcon
              className="mx-auto size-8 text-muted-foreground"
              weight="light"
            />
            <p className="mt-4 font-serif text-2xl">No categories yet.</p>
            <p className="mt-2 text-sm text-muted-foreground">
              Every product sits in one; start with the top level, like
              Clothing.
            </p>
          </div>
        ) : (
          <ul aria-label="Categories" className="divide-y divide-border">
            {ordered.map((category) => (
              <li
                key={category.id}
                className="group flex h-14 items-center justify-between gap-3 pr-3 transition-colors hover:bg-muted/40"
                style={{ paddingLeft: `${1.25 + category.depth * 1.75}rem` }}
              >
                <div className="flex min-w-0 items-center gap-3">
                  {category.depth > 0 && (
                    <span aria-hidden className="h-px w-3 shrink-0 bg-border" />
                  )}
                  <div className="min-w-0">
                    <p
                      className={
                        category.depth === 0
                          ? `truncate font-serif text-xl leading-tight ${category.show_in_nav ? "" : "text-muted-foreground"}`
                          : `truncate text-[0.8125rem] ${category.show_in_nav ? "" : "text-muted-foreground"}`
                      }
                    >
                      {category.name}
                      {category.parent_id && (
                        <span className="sr-only">
                          , in {categoryPath(nodes, category.parent_id)}
                        </span>
                      )}
                    </p>
                    <p className="flex items-center gap-2 truncate font-mono text-[0.625rem] text-muted-foreground">
                      /{category.slug}
                      <MenuReach
                        slug={category.slug}
                        root={category.depth === 0}
                        showInNav={category.show_in_nav}
                      />
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={visibility.isPending}
                    aria-pressed={!category.show_in_nav}
                    onClick={() => visibility.mutate(category)}
                  >
                    {category.show_in_nav ? (
                      <EyeSlashIcon data-icon="inline-start" />
                    ) : (
                      <EyeIcon data-icon="inline-start" />
                    )}
                    {category.show_in_nav ? "Hide" : "Show"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="hidden sm:inline-flex sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100"
                    onClick={() =>
                      setEditing({ mode: "create", parentId: category.id })
                    }
                  >
                    <PlusIcon data-icon="inline-start" />
                    Subcategory
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      className={buttonVariants({
                        variant: "ghost",
                        size: "icon-sm",
                      })}
                      aria-label={`Actions for ${category.name}`}
                    >
                      <DotsThreeIcon className="size-5" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48 p-1">
                      <DropdownMenuItem
                        onClick={() => setEditing({ mode: "edit", category })}
                      >
                        <PencilSimpleIcon />
                        Rename or move
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() =>
                          setEditing({ mode: "create", parentId: category.id })
                        }
                      >
                        <PlusIcon />
                        Add subcategory
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => setDeleting(category)}
                      >
                        <TrashIcon />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <CategoryDialog
        nodes={nodes}
        editing={editing}
        onClose={() => setEditing(null)}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this category?"
        description={
          deleting && (
            <>
              <span className="text-foreground">{deleting.name}</span> is
              removed. Its products stay but lose their category until you
              choose another
              {childCount(deleting.id) > 0 &&
                `, and its ${childCount(deleting.id) === 1 ? "subcategory moves" : `${childCount(deleting.id)} subcategories move`} to the top level`}
              .
            </>
          )
        }
        confirmLabel="Delete category"
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </div>
  );
}

export function CategoryDialog({
  nodes,
  editing,
  onClose,
  onCreated,
}: {
  nodes: CategoryNode[];
  editing: Editing | null;
  onClose: () => void;
  /** Called with a newly created category's id (not on edits). */
  onCreated?: (id: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const key =
    editing === null
      ? "closed"
      : editing.mode === "edit"
        ? editing.category.id
        : `new-${editing.parentId ?? ROOT}`;
  return (
    <Dialog
      open={editing !== null}
      onOpenChange={(open) => !open && !busy && onClose()}
    >
      <DialogContent className="gap-0 p-0 sm:max-w-md">
        {editing && (
          <CategoryForm
            key={key}
            nodes={nodes}
            editing={editing}
            onBusyChange={setBusy}
            onDone={onClose}
            onCreated={onCreated}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CategoryForm({
  nodes,
  editing,
  onBusyChange,
  onDone,
  onCreated,
}: {
  nodes: CategoryNode[];
  editing: Editing;
  onBusyChange: (busy: boolean) => void;
  onDone: () => void;
  onCreated?: (id: string) => void;
}) {
  const category = editing.mode === "edit" ? editing.category : null;
  const [name, setName] = useState(category?.name ?? "");
  const [parent, setParent] = useState(
    (category
      ? category.parent_id
      : editing.mode === "create"
        ? editing.parentId
        : null) ?? ROOT,
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  // A category can't move under itself or anything below it.
  const parents = useMemo(() => {
    const blocked = category
      ? subtreeIds(nodes, category.id)
      : new Set<string>();
    return [
      { value: ROOT, label: "None (top level)", depth: 0 },
      ...orderTree(nodes)
        .filter((n) => !blocked.has(n.id))
        .map((n) => ({
          value: n.id,
          label: categoryPath(nodes, n.id),
          depth: n.depth,
        })),
    ];
  }, [nodes, category]);

  const save = useAdminMutation({
    mutationFn: async (body: { name: string; parent_id?: string }) => {
      if (category) {
        await adminUpdateCategory({
          path: { id: category.id },
          body,
          throwOnError: true,
        });
      } else {
        const { data } = await adminCreateCategory({
          body,
          throwOnError: true,
        });
        onCreated?.(data.data.id);
      }
    },
    quietOnFieldErrors: true,
    failure: "Couldn't save the category.",
    success: category ? "Category saved" : "Category added",
    onSuccess: () => {
      onBusyChange(false);
      onDone();
    },
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    // Opened from the product form, this form sits in a portal inside it,
    // and React submit events bubble through portals.
    e.stopPropagation();
    const parsed = CategoryBodySchema.safeParse({
      name,
      ...(parent !== ROOT && { parent_id: parent }),
    });
    if (!parsed.success) {
      setErrors(friendlyFieldErrors(parsed.error, { name: "a name" }));
      return;
    }
    onBusyChange(true);
    save.mutate(parsed.data, {
      onError: (error) => {
        onBusyChange(false);
        const apiError = getApiError(error);
        if (apiError?.code === "CATEGORY_ALREADY_EXISTS") {
          setErrors({ name: "Another category already has this name" });
        } else {
          setErrors(mapFieldErrors(apiError?.errors));
        }
      },
    });
  }

  const parentName =
    editing.mode === "create" && editing.parentId
      ? categoryPath(nodes, editing.parentId)
      : null;

  return (
    <form onSubmit={submit} noValidate>
      <DialogHeader className="gap-1 border-b border-border px-6 py-5">
        <DialogTitle className="font-serif text-2xl font-normal">
          {category
            ? `Edit ${category.name}`
            : parentName
              ? "New subcategory"
              : "New category"}
        </DialogTitle>
        <DialogDescription className="text-xs">
          {category
            ? "Renaming changes its address in the store."
            : parentName
              ? `Inside ${parentName}.`
              : "Names are unique across the store."}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-5 px-6 py-6">
        <Field data-invalid={Boolean(errors.name)}>
          <FieldLabel
            htmlFor="category-name"
            className="eyebrow !text-foreground"
          >
            Name
          </FieldLabel>
          <Input
            id="category-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setErrors({});
            }}
            maxLength={20}
            autoComplete="off"
            aria-invalid={Boolean(errors.name)}
          />
          <FieldError key={errors.name} className="animate-rise">
            {errors.name}
          </FieldError>
        </Field>
        <Field data-invalid={Boolean(errors.parent_id)}>
          <FieldLabel
            htmlFor="category-parent"
            className="eyebrow !text-foreground"
          >
            Parent
          </FieldLabel>
          <Select
            value={parent}
            onValueChange={(value) => value && setParent(value)}
            items={parents}
          >
            <SelectTrigger id="category-parent" className="h-10 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {parents.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  <span
                    style={{
                      paddingLeft: `${p.value === ROOT ? 0 : p.depth}rem`,
                    }}
                  >
                    {p.value === ROOT ? p.label : p.label.split(" / ").at(-1)}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldError>{errors.parent_id}</FieldError>
        </Field>
      </div>
      <DialogFooter className="border-t border-border px-6 py-4">
        <Button
          type="button"
          variant="outline"
          onClick={onDone}
          disabled={save.isPending}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving…" : category ? "Save" : "Add category"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * How many visible products a category holds (its subcategories included)
 * and whether that puts it in the shop's menu: a category with none is
 * left out, so shoppers never land on an empty page.
 */
function MenuReach({
  slug,
  root,
  showInNav,
}: {
  slug: string;
  root: boolean;
  showInNav: boolean;
}) {
  const count = useQuery({
    queryKey: ["admin", "category-reach", slug],
    queryFn: async () => {
      const { data } = await listCategoryProducts({
        path: { slug },
        throwOnError: true,
      });
      return data.meta.total;
    },
    staleTime: 30_000,
  });
  if (count.data === undefined) return null;
  const stocked = count.data > 0;
  const shown = showInNav && stocked;
  return (
    <span
      className={
        shown
          ? "rounded-full bg-success/10 px-2 py-0.5 font-sans text-success"
          : "rounded-full bg-muted px-2 py-0.5 font-sans"
      }
      title={
        !showInNav
          ? "Hidden from the shop menu. The category page still opens from a direct link."
          : stocked
            ? undefined
            : "Add a visible product to it (or a subcategory) to show it to shoppers"
      }
    >
      {count.data} {count.data === 1 ? "product" : "products"} ·{" "}
      {!showInNav
        ? "hidden from the menu"
        : shown
          ? root
            ? "in the shop menu"
            : "in its menu"
          : "not in the menu yet"}
    </span>
  );
}

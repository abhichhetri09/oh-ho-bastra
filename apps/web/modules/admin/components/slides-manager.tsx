"use client";

import { useState } from "react";
import Image from "next/image";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import {
  HomeSlideBodySchema,
  MAX_HOME_SLIDES,
  type AdminHomeSlide,
  type HomeSlideBody,
} from "@repo/types";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  adminCreateSlide,
  adminDeleteSlide,
  adminOrderSlides,
  adminUpdateSlide,
} from "@/lib/api/client";
import { getApiError, mapFieldErrors } from "@/lib/api/errors";
import { friendlyFieldErrors, withoutErrors } from "@/lib/forms";
import { useAdminMutation } from "../hooks/use-admin-mutation";
import { adminKeys } from "../keys";
import { site } from "@/lib/site";
import type { StoredImage } from "../lib/upload";
import { useAdminSlides } from "../queries";
import { ImageManager } from "./image-manager";
import { ToggleField } from "./product-form";

type Editing = { mode: "create" } | { mode: "edit"; slide: AdminHomeSlide };

/**
 * Landing-page slides: add a picture and a title, hide one without
 * deleting it, and set the order shoppers see.
 */
export function SlidesManager() {
  const slides = useAdminSlides();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<AdminHomeSlide | null>(null);
  const list = slides.data ?? [];
  const currentHero = list.find((slide) => slide.is_active);

  const reorder = useAdminMutation({
    mutationFn: async (ids: string[]) => {
      const { data } = await adminOrderSlides({
        body: { ids },
        throwOnError: true,
      });
      return data.data;
    },
    failure: "Couldn't reorder the slides.",
    invalidate: [adminKeys.slides()],
  });

  const remove = useAdminMutation({
    mutationFn: async (slide: AdminHomeSlide) => {
      await adminDeleteSlide({
        path: { slideID: slide.id },
        throwOnError: true,
      });
    },
    success: (_, slide) => `${slide.title} was deleted`,
    failure: "Couldn't delete the slide.",
    invalidate: [adminKeys.slides()],
    onSuccess: () => setDeleting(null),
  });

  function move(index: number, delta: number) {
    const next = index + delta;
    if (next < 0 || next >= list.length) return;
    const ids = list.map((s) => s.id);
    const [id] = ids.splice(index, 1);
    ids.splice(next, 0, id!);
    reorder.mutate(ids);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {list.length} of {MAX_HOME_SLIDES} slides
        </p>
        <Button
          onClick={() => setEditing({ mode: "create" })}
          disabled={list.length >= MAX_HOME_SLIDES}
        >
          <PlusIcon data-icon="inline-start" />
          Add slide
        </Button>
      </div>

      {!slides.isPending && !slides.isError && (
        <div className="flex flex-col gap-4 rounded-panel border border-border bg-card p-4 sm:flex-row sm:items-center">
          <div className="relative h-28 w-full shrink-0 overflow-hidden rounded-media bg-muted sm:h-24 sm:w-44">
            <Image
              src={currentHero?.image ?? site.hero.image}
              alt=""
              fill
              sizes="176px"
              className="object-cover"
            />
          </div>
          <div className="min-w-0">
            <p className="font-mono text-[0.625rem] tracking-[0.16em] text-muted-foreground uppercase">
              Current hero
            </p>
            <p className="mt-1 truncate text-sm font-medium">
              {currentHero?.title ?? "Default t-shirt photo"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {currentHero
                ? "This is the first slide that is on. Shoppers see its picture, title, and line of copy. Move another slide above it to change the hero."
                : "No slide is on, so the home page uses the default t-shirt photo and headline."}
            </p>
          </div>
        </div>
      )}

      {slides.isPending ? (
        <div className="space-y-3">
          <Skeleton className="h-28 rounded-panel" />
          <Skeleton className="h-28 rounded-panel" />
        </div>
      ) : slides.isError ? (
        <div className="rounded-panel border border-border py-16 text-center">
          <p className="mb-4 text-sm text-muted-foreground">
            The slides couldn&apos;t load.
          </p>
          <Button variant="outline" onClick={() => slides.refetch()}>
            Try again
          </Button>
        </div>
      ) : list.length === 0 ? (
        <div className="rounded-panel border border-border px-6 py-16 text-center">
          <p className="font-serif text-2xl">No slides yet.</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Add a picture, title, and line of copy to replace the default hero
            at the top of the home page. Later slides show under it.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {list.map((slide, index) => (
            <li
              key={slide.id}
              className="flex flex-col gap-4 rounded-panel border border-border bg-card p-4 sm:flex-row sm:items-center"
            >
              <div className="relative h-24 w-full shrink-0 overflow-hidden rounded-media bg-muted sm:h-20 sm:w-36">
                <Image
                  src={slide.image}
                  alt=""
                  fill
                  sizes="144px"
                  className="object-cover"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{slide.title}</p>
                {slide.body && (
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {slide.body}
                  </p>
                )}
                {(slide.id === currentHero?.id || !slide.is_active) && (
                  <p className="mt-1 truncate font-mono text-[0.625rem] text-muted-foreground">
                    {slide.id === currentHero?.id ? "Current hero" : "Hidden"}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Move ${slide.title} up`}
                  disabled={index === 0 || reorder.isPending}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUpIcon />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Move ${slide.title} down`}
                  disabled={index === list.length - 1 || reorder.isPending}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDownIcon />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Edit ${slide.title}`}
                  onClick={() => setEditing({ mode: "edit", slide })}
                >
                  <PencilSimpleIcon />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Delete ${slide.title}`}
                  onClick={() => setDeleting(slide)}
                >
                  <TrashIcon />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <SlideDialog editing={editing} onClose={() => setEditing(null)} />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this slide?"
        description={
          <>
            <span className="text-foreground">{deleting?.title}</span> leaves
            the home page. To hide it for now, switch it off instead.
          </>
        }
        confirmLabel="Delete slide"
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </div>
  );
}

function SlideDialog({
  editing,
  onClose,
}: {
  editing: Editing | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={editing !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        {editing && (
          <SlideForm
            key={editing.mode === "edit" ? editing.slide.id : "new"}
            slide={editing.mode === "edit" ? editing.slide : undefined}
            onDone={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SlideForm({
  slide,
  onDone,
}: {
  slide?: AdminHomeSlide;
  onDone: () => void;
}) {
  const [images, setImages] = useState<StoredImage[]>(
    slide ? [{ url: slide.image, public_id: slide.image_public_id }] : [],
  );
  const [title, setTitle] = useState(slide?.title ?? "");
  const [body, setBody] = useState(slide?.body ?? "");
  const [active, setActive] = useState(slide?.is_active ?? true);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useAdminMutation({
    mutationFn: async (payload: HomeSlideBody) => {
      if (slide) {
        await adminUpdateSlide({
          path: { slideID: slide.id },
          body: payload,
          throwOnError: true,
        });
      } else {
        await adminCreateSlide({ body: payload, throwOnError: true });
      }
    },
    success: slide ? "Slide saved" : "Slide added",
    failure: "Couldn't save the slide.",
    quietOnFieldErrors: true,
    invalidate: [adminKeys.slides()],
    onSuccess: onDone,
  });

  function submit() {
    const image = images[0];
    const parsed = HomeSlideBodySchema.safeParse({
      image: image?.url,
      image_public_id: image?.public_id,
      title,
      body,
      is_active: active,
    });
    if (!parsed.success) {
      setErrors(
        friendlyFieldErrors(parsed.error, {
          image: "a picture",
          image_public_id: "a picture",
          title: "a title",
          body: "a line of copy",
        }),
      );
      return;
    }
    setErrors({});
    save.mutate(parsed.data, {
      onError: (error) => {
        const fields = mapFieldErrors(getApiError(error)?.errors);
        if (fields) setErrors(fields);
      },
    });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{slide ? "Edit slide" : "New slide"}</DialogTitle>
        <DialogDescription>
          A wide picture works best. The title and line of copy show on the
          slide. The title is also used as the picture description.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-5">
        <Field>
          <FieldLabel>Picture</FieldLabel>
          <ImageManager
            images={images}
            onChange={(next) => {
              setImages(next);
              setErrors((prev) =>
                withoutErrors(prev, "image", "image_public_id"),
              );
            }}
            max={1}
            invalid={Boolean(errors.image || errors.image_public_id)}
            onUploadingChange={setUploading}
            label="Slide picture"
          />
          <FieldError>{errors.image ?? errors.image_public_id}</FieldError>
        </Field>

        <Field>
          <FieldLabel htmlFor="slide-title">Title</FieldLabel>
          <Input
            id="slide-title"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setErrors((prev) => withoutErrors(prev, "title"));
            }}
            maxLength={80}
          />
          <FieldError>{errors.title}</FieldError>
        </Field>

        <Field>
          <FieldLabel htmlFor="slide-body">Line of copy</FieldLabel>
          <Textarea
            id="slide-body"
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              setErrors((prev) => withoutErrors(prev, "body"));
            }}
            maxLength={200}
            rows={3}
          />
          <FieldError>{errors.body}</FieldError>
        </Field>

        <ToggleField
          id="slide-active"
          label="Show on the home page"
          description="The first slide that is on becomes the hero. Hidden slides stay here, off the home page."
          checked={active}
          onChange={setActive}
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="button"
          onClick={submit}
          disabled={save.isPending || uploading}
        >
          {save.isPending
            ? "Saving…"
            : uploading
              ? "Uploading…"
              : slide
                ? "Save slide"
                : "Add slide"}
        </Button>
      </DialogFooter>
    </>
  );
}

"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Image, { type StaticImageData } from "next/image";
import {
  ImageSquareIcon,
  TrashIcon,
  UploadSimpleIcon,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { adminCreateUpload } from "@/lib/api/client";
import { getApiError } from "@/lib/api/errors";
import { ACCEPTED_IMAGES, rejectImage, uploadImage } from "../lib/upload";

/**
 * Upload or clear a size-chart image. The preview is the chart shoppers
 * would see: the saved image, or the fallback when this slot is empty.
 */
export function SizeGuideUpload({
  title,
  description,
  value,
  fallback,
  fallbackLabel,
  emptyLabel = "No chart yet",
  clearLabel,
  onSave,
  savedMessage,
  clearedMessage,
  compact = false,
  onBusyChange,
}: {
  title: string;
  description: ReactNode;
  value: string | null;
  /** Shown when this slot is empty. Omit to leave the preview blank. */
  fallback?: string | StaticImageData;
  fallbackLabel?: string;
  emptyLabel?: string;
  clearLabel: string;
  onSave: (url: string | null) => Promise<string | null>;
  savedMessage: string;
  clearedMessage: string;
  compact?: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [chart, setChart] = useState(value);
  const [progress, setProgress] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setChart(value);
  }, [value]);

  async function save(url: string | null) {
    setSaving(true);
    try {
      const saved = await onSave(url);
      setChart(saved);
      toast.success(saved ? savedMessage : clearedMessage);
    } catch (error) {
      toast.error(
        getApiError(error)?.message ?? "Couldn't save the size guide.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function upload(file: File) {
    const problem = rejectImage(file);
    if (problem) {
      toast.error(problem);
      return;
    }
    setProgress(0);
    try {
      const { data } = await adminCreateUpload({
        body: {
          content_type: file.type as
            | "image/jpeg"
            | "image/png"
            | "image/webp"
            | "image/avif",
          content_length: file.size,
        },
        throwOnError: true,
      });
      const image = await uploadImage(file, data.data, setProgress);
      await save(image.url);
    } catch (error) {
      toast.error(
        getApiError(error)?.message ??
          (error instanceof Error ? error.message : "The upload failed."),
      );
    } finally {
      setProgress(null);
    }
  }

  const busy = progress !== null || saving;
  const preview = chart ?? fallback ?? null;

  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  return (
    <div
      className={
        compact
          ? "grid gap-4 sm:grid-cols-[minmax(0,12rem)_1fr] sm:items-start"
          : "grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
      }
    >
      <div className="relative overflow-hidden rounded-control border border-border bg-muted/40">
        {preview ? (
          <Image
            src={preview}
            alt={chart ? `${title} size chart` : (fallbackLabel ?? title)}
            width={720}
            height={960}
            className="h-auto max-h-64 w-full object-contain object-left"
          />
        ) : (
          <div className="flex h-40 items-center justify-center px-3 text-center text-xs text-muted-foreground">
            {emptyLabel}
          </div>
        )}
        {!chart && fallbackLabel && (
          <p className="absolute inset-x-0 bottom-0 bg-background/90 px-2 py-1 text-[0.7rem] text-muted-foreground">
            {fallbackLabel}
          </p>
        )}
        {progress !== null && (
          <span
            className="absolute inset-x-0 bottom-0 h-0.5 bg-clay transition-[width]"
            style={{ width: `${progress * 100}%` }}
          />
        )}
      </div>
      <div className="space-y-3">
        <div>
          <h3 className="text-sm font-medium">{title}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{description}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept={ACCEPTED_IMAGES}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void upload(file);
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            {chart ? (
              <ImageSquareIcon data-icon="inline-start" />
            ) : (
              <UploadSimpleIcon data-icon="inline-start" />
            )}
            {progress !== null
              ? `Uploading ${Math.round(progress * 100)}%`
              : saving
                ? "Saving…"
                : chart
                  ? "Replace chart"
                  : "Upload chart"}
          </Button>
          {chart && (
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => void save(null)}
            >
              <TrashIcon data-icon="inline-start" />
              {clearLabel}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

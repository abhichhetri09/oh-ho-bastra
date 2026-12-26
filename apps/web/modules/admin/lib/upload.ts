import { MAX_IMAGE_BYTES } from "@repo/types";
import type { UploadTicket } from "@repo/types";

/** An image as products and variants store it: its URL and storage key. */
export type StoredImage = { url: string; public_id: string };

export { MAX_IMAGE_BYTES };
export const ACCEPTED_IMAGES = "image/jpeg,image/png,image/webp,image/avif";

/** Why a file can't be uploaded, or null when it can. */
export function rejectImage(file: File): string | null {
  if (!ACCEPTED_IMAGES.split(",").includes(file.type)) {
    return `${file.name} isn't a JPEG, PNG, WebP or AVIF image`;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return `${file.name} is over 10 MB`;
  }
  return null;
}

/**
 * Uploads one file straight from the browser to R2 with a presigned PUT
 * from the API (the R2 secret never leaves the server). XHR rather than
 * fetch, for upload progress.
 */
export function uploadImage(
  file: File,
  ticket: UploadTicket,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<StoredImage> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", ticket.upload_url);
    xhr.setRequestHeader("Content-Type", ticket.content_type);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve({ url: ticket.url, public_id: ticket.public_id });
        return;
      }
      reject(new Error("The upload failed"));
    };
    xhr.onerror = () => reject(new Error("The upload failed"));
    xhr.onabort = () => reject(new DOMException("Aborted", "AbortError"));
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(file);
  });
}

/** Moves the item at `from` to `to`, returning a new array. */
export function move<T>(items: readonly T[], from: number, to: number): T[] {
  if (to < 0 || to >= items.length || from === to) return [...items];
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

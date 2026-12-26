import { randomUUID } from "node:crypto";
import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Config } from "../config";

// Cloudflare R2: the admin's browser uploads straight to the bucket with a
// short-lived presigned PUT, and deleting a product or slide removes its
// objects. Reads go through the bucket's public URL.

/** Where admin uploads land; only objects in it are ever deleted. */
export const PRODUCT_FOLDER = "ohhobastra/products";

/** The largest image the admin may upload. */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

/** How long a presigned upload stays valid. */
export const UPLOAD_TTL_SECONDS = 60 * 60;

/** Content types an upload may have, and the file extension each is stored as. */
export const IMAGE_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
} as const;

export type ImageContentType = keyof typeof IMAGE_TYPES;

const PRODUCT_KEY =
  /^ohhobastra\/products\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|avif)$/;

/**
 * A ticket for one direct browser upload. PUT the file to upload_url with
 * Content-Type set to content_type; then store url and public_id.
 */
export interface UploadTicket {
  upload_url: string;
  url: string;
  public_id: string;
  content_type: string;
  expires_in: number;
}

export interface ImageStore {
  /** A presigned PUT for one image of this type, into PRODUCT_FOLDER. */
  createUpload(contentType: ImageContentType): Promise<UploadTicket>;
  /**
   * Whether an image is one of our product uploads: on this bucket's public
   * URL, under the object key it was stored with.
   */
  owns(imageUrl: string, publicId: string): boolean;
  deleteImage(publicId: string): Promise<void>;
}

/** How long one delete may take. */
const DELETE_TIMEOUT_MS = 60_000;

export class R2Client implements ImageStore {
  private readonly client: S3Client;
  private readonly publicUrl: string;

  constructor(
    accountId: string,
    accessKeyId: string,
    secretAccessKey: string,
    private readonly bucket: string,
    publicUrl: string,
  ) {
    if (
      !accountId ||
      !accessKeyId ||
      !secretAccessKey ||
      !bucket ||
      !publicUrl
    ) {
      throw new Error("r2: missing required credentials");
    }
    this.publicUrl = publicUrl.replace(/\/+$/, "");
    // R2 rejects the AWS SDK's default CRC32 checksums on presigned PUTs.
    this.client = new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }

  /** The public URL of an object key. */
  objectUrl(publicId: string): string {
    return `${this.publicUrl}/${publicId
      .split("/")
      .map(encodeURIComponent)
      .join("/")}`;
  }

  async createUpload(contentType: ImageContentType): Promise<UploadTicket> {
    const ext = IMAGE_TYPES[contentType];
    if (!ext) throw new Error(`r2: unsupported type ${contentType}`);
    const publicId = `${PRODUCT_FOLDER}/${randomUUID()}.${ext}`;
    // Content-Type is signed, so the PUT has to send the same one. Size is
    // checked when the ticket is issued; the browser sets Content-Length.
    const uploadUrl = await getSignedUrl(
      this.client,
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: publicId,
        ContentType: contentType,
      }),
      { expiresIn: UPLOAD_TTL_SECONDS },
    );
    return {
      upload_url: uploadUrl,
      url: this.objectUrl(publicId),
      public_id: publicId,
      content_type: contentType,
      expires_in: UPLOAD_TTL_SECONDS,
    };
  }

  /**
   * Only our own uploads may be deleted. The public id arrives separately
   * from the URL, so it has to match it, and it has to be a key we issued.
   */
  owns(imageUrl: string, publicId: string): boolean {
    return PRODUCT_KEY.test(publicId) && imageUrl === this.objectUrl(publicId);
  }

  async deleteImage(publicId: string): Promise<void> {
    if (!PRODUCT_KEY.test(publicId)) {
      throw new Error(`r2: refusing to delete ${publicId}`);
    }
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: publicId }),
      { abortSignal: AbortSignal.timeout(DELETE_TIMEOUT_MS) },
    );
  }
}

/** The client for cfg's credentials; startup fails without them. */
export function createImageStore(cfg: Config): ImageStore {
  try {
    return new R2Client(
      cfg.r2AccountId,
      cfg.r2AccessKeyId,
      cfg.r2SecretAccessKey,
      cfg.r2Bucket,
      cfg.r2PublicUrl,
    );
  } catch (err) {
    throw new Error(`r2: ${err instanceof Error ? err.message : String(err)}`);
  }
}

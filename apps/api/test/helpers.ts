import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, beforeEach } from "vitest";
import { buildApp } from "../src/app";
import { newAccessToken } from "../src/auth/tokens";
import type { Config } from "../src/config";
import { loadConfig } from "../src/config";
import { createGuestUser, createUser, type User } from "../src/db/gen";
import { createPool, type Pool } from "../src/db/pool";
import { CheckoutService } from "../src/checkout/service";
import type { Deps } from "../src/deps";
import type { ImageStore } from "../src/services/r2";
import { testDatabaseUrl } from "./db-url";

process.env.LOG_LEVEL ??= "silent";

export const testConfig = (): Config => ({
  ...loadConfig(),
  production: false,
  databaseUrl: testDatabaseUrl(),
  jwtAccessSecret: "test-access-secret-0123456789abcdef0123456789",
  jwtRefreshSecret: "test-refresh-secret-0123456789abcdef012345678",
  frontendUrl: "http://localhost:3000",
  stripeSecretKey: "",
  stripeWebhookSecrets: [],
  smtpHost: "",
  cookieDomain: "",
  trustedProxies: [],
  // Suites sign in many times from one ip; test/rate-limit.test.ts turns them on.
  authRateLimits: false,
  openapiPath: "openapi.json",
});

/**
 * One app over the test database per test file, with every table emptied
 * before each test. Pass overrides for services a test needs (payments,
 * mail, ...).
 */
export function setupTestApp(overrides: Partial<Deps> = {}) {
  const cfg = testConfig();
  const db: Pool = createPool(cfg.databaseUrl);
  const deps: Deps = {
    cfg,
    db,
    images: fakeImages(),
    payments: null,
    checkout: new CheckoutService(db, null, cfg.frontendUrl),
    mailer: null,
    ...overrides,
  };
  const { app, routes } = buildApp(deps);

  beforeEach(async () => {
    await resetDatabase(db);
  });
  afterAll(async () => {
    await db.end();
  });

  return { app, routes, db, cfg, deps, http: () => request(app) };
}

/** An image store that hands out fixed URLs and records deletes. */
export function fakeImages(): ImageStore & { deleted: string[] } {
  const deleted: string[] = [];
  return {
    deleted,
    createUpload: async (contentType) => ({
      upload_url: "https://r2.test/upload",
      url: "https://images.test/ohhobastra/products/upload.jpg",
      public_id: "ohhobastra/products/upload.jpg",
      content_type: contentType,
      expires_in: 3600,
    }),
    owns: (url, publicId) =>
      publicId.startsWith("ohhobastra/products/") &&
      (url === `https://images.test/${publicId}` ||
        url === `https://images.test/${publicId}.jpg`),
    deleteImage: async (publicId) => {
      deleted.push(publicId);
    },
  };
}

/**
 * Empties every table except the migration bookkeeping, then seeds the
 * store's settings row as its migration does (the cart and checkout read
 * the shipping rule from it).
 */
export async function resetDatabase(db: Pool) {
  const { rows } = await db.query<{ tablename: string }>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'",
  );
  if (rows.length) {
    await db.query(
      `TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`,
    );
  }
  await db.query("INSERT INTO store_settings DEFAULT VALUES");
}

export const TEST_PASSWORD = "secret123";

/** A customer or admin: unlike a guest, it always has an email. */
export type Account = User & { email: string };

/** A user (customer by default) with TEST_PASSWORD, hashed cheaply. */
export async function makeUser(
  db: Pool,
  fields: Partial<Pick<Account, "name" | "email" | "role" | "image_url">> = {},
): Promise<Account> {
  const email = fields.email ?? `user-${randomUUID().slice(0, 8)}@example.com`;
  const user = await createUser(db, {
    name: fields.name ?? "Ada Lovelace",
    email,
    password_hash: await bcrypt.hash(TEST_PASSWORD, 4),
    role: fields.role ?? "customer",
    image_url: fields.image_url ?? null,
  });
  if (!user) throw new Error("createUser returned no row");
  return { ...user, email };
}

/** A guest (a hidden user for shopping without an account). */
export async function makeGuest(db: Pool): Promise<User> {
  const guest = await createGuestUser(db);
  if (!guest) throw new Error("createGuestUser returned no row");
  return guest;
}

/** A Cookie header that signs in as user (an access token only). */
export function cookieFor(cfg: Config, user: User): string {
  return `access_token=${newAccessToken(cfg, user)}`;
}

/** A new user of the role and the Cookie header that signs in as them. */
export async function signIn(
  db: Pool,
  cfg: Config,
  role: "customer" | "admin" = "customer",
) {
  const user = await makeUser(db, { role });
  return { user, cookie: cookieFor(cfg, user) };
}

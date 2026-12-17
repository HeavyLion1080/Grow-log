// Pure helper for scripts/migrate.mts, kept apart so it can be tested without a database.
import { describeDatabase } from "./reset-target.mts";

// The URL to migrate, or null to skip. Only Vercel's production build migrates: preview builds use
// the dev branch, which is migrated by hand while building, and local builds never migrate.
// Production without a database URL throws, so the deploy fails instead of shipping code ahead
// of its schema. The unpooled URL is preferred, since migrations run in a transaction, but only if
// it's the same database the app uses (DATABASE_URL, see db/index.ts). Otherwise it throws.
export function migrateUrl(env: Record<string, string | undefined>): string | null {
  if (env.VERCEL_ENV !== "production") return null;
  const app = env.DATABASE_URL?.trim();
  if (!app) {
    throw new Error(
      "DATABASE_URL is not set for this production build. Make it available at build time in Vercel.",
    );
  }
  const unpooled = env.DATABASE_URL_UNPOOLED?.trim();
  if (!unpooled) return app;
  const appEndpoint = describeDatabase(app).endpoint;
  const unpooledEndpoint = describeDatabase(unpooled).endpoint;
  if (appEndpoint !== unpooledEndpoint) {
    throw new Error(
      `DATABASE_URL_UNPOOLED (${unpooledEndpoint}) is not the app's database (${appEndpoint}). Fix or remove it in Vercel.`,
    );
  }
  return unpooled;
}

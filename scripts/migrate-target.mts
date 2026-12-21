// Pure helper for scripts/migrate.mts, kept apart so it can be tested without a database.
import { describeDatabase } from "./reset-target.mts";

// The URL to migrate, or null to skip. Only Vercel's production build migrates: preview builds use
// the dev branch, which is migrated by hand while building, and local builds never migrate.
// Production without a database URL throws, so the deploy fails instead of shipping code ahead
// of its schema. So does a production build on a computer (`vercel build` after pulling production
// settings): it's told apart by .env.local, which is gitignored, so Vercel's build never has it, and
// every computer set up for this app does. VERCEL and CI can't tell: `vercel env pull` writes VERCEL=1,
// and a wrong guess would make Vercel skip migrations. The unpooled URL is preferred, since migrations run in a transaction, but only if
// it's the same database the app uses (DATABASE_URL, see db/index.ts). Otherwise it throws.
export function migrateUrl(env: Record<string, string | undefined>, hasEnvLocal: boolean): string | null {
  if (env.VERCEL_ENV !== "production") return null;
  if (hasEnvLocal) {
    throw new Error(
      "This is a production build on a computer (.env.local is here). Live only migrates in Vercel's own production build.",
    );
  }
  const app = env.DATABASE_URL?.trim();
  if (!app) {
    throw new Error(
      "DATABASE_URL is not set for this production build. Make it available at build time in Vercel.",
    );
  }
  const unpooled = env.DATABASE_URL_UNPOOLED?.trim();
  if (!unpooled) return app;
  const appEndpoint = describeDatabase(app).endpoint;
  const unpooledEndpoint = describeDatabase(unpooled, "DATABASE_URL_UNPOOLED").endpoint;
  if (appEndpoint !== unpooledEndpoint) {
    throw new Error(
      `DATABASE_URL_UNPOOLED (${unpooledEndpoint}) is not the app's database (${appEndpoint}). Fix or remove it in Vercel.`,
    );
  }
  return unpooled;
}

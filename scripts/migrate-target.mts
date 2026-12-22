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

/** One entry of drizzle/meta/_journal.json: `when` is saved as `created_at` once it's applied. */
export type JournalEntry = { when: number; tag: string };

/**
 * What the build log says about this deploy's migrations (T13c16), so checking that a merge applied
 * its migration doesn't need the count from before. `before` and `after` are the `created_at` of
 * every applied migration, read before and after migrating.
 */
export function migrationReport(
  journal: JournalEntry[],
  before: (string | number)[],
  after: (string | number)[],
): string {
  const had = new Set(before.map(Number));
  const applied = after.map(Number).filter((when) => !had.has(when));
  const total = `${after.length} migrations applied in total.`;
  if (applied.length === 0) return `No new migrations. ${total}`;
  const names = applied
    .toSorted((a, b) => a - b)
    .map((when) => journal.find((e) => e.when === when)?.tag ?? `one from ${new Date(when).toISOString()}`);
  return `Applied ${applied.length}: ${names.join(", ")}. ${total}`;
}

/**
 * The direct URL of a Neon database: the same one without "-pooler" in its host. The migration lock
 * (T13c7) is a session lock, which Neon's pooler doesn't keep: the lock and the unlock could land
 * on different connections, and a lock left behind would stall every later deploy.
 */
export function directUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hostname = parsed.hostname.replace(/^([^.]+)-pooler\./, "$1.");
  return parsed.toString();
}

/**
 * Migrations drizzle would skip without a word (T157): not applied, but older than the newest one
 * that is, e.g. after two branches each made one and were merged out of order. Drizzle only applies
 * migrations newer than the newest applied one. `applied` is the `created_at` of every applied one.
 */
export function skippedMigrations(journal: JournalEntry[], applied: (string | number)[]): string[] {
  const done = new Set(applied.map(Number));
  const newest = Math.max(0, ...done);
  return journal.filter((e) => e.when < newest && !done.has(e.when)).map((e) => e.tag);
}

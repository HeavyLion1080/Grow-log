// Runs every pending migration on the live database, after `next build` on Vercel's production build
// (see "build" in package.json). Does nothing anywhere else. A failed migration fails the deploy, so
// the version already live keeps running. Migrate the dev branch by hand: npx drizzle-kit migrate.
import { existsSync, readFileSync } from "node:fs";
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";
import { migrateUrl, migrationReport, type JournalEntry } from "./migrate-target.mts";
import { describeDatabase } from "./reset-target.mts";

const url = migrateUrl(process.env, existsSync(".env.local"));
if (!url) {
  console.log("Not a Vercel production build: skipping migrations.");
  process.exit(0);
}

const target = describeDatabase(url);
console.log(`Migrating ${target.endpoint} (database ${target.database})...`);
const pool = new Pool({ connectionString: url });
/** When each applied migration was made. None yet on a database that was never migrated. */
async function appliedMigrations(): Promise<string[]> {
  const exists = await pool.query("SELECT to_regclass('drizzle.__drizzle_migrations') AS t");
  if (!exists.rows[0].t) return [];
  const r = await pool.query("SELECT created_at FROM drizzle.__drizzle_migrations");
  return r.rows.map((row) => String(row.created_at));
}

// Two production builds can run at once, e.g. two merges close together. The second one waits here
// until the first is done, then finds nothing left to apply (T13c7). The lock is held on its own
// connection and ends with it, also if this script dies.
const MIGRATE_LOCK = 4_120_313; // Any fixed number: only this script takes it.
const lock = await pool.connect();
try {
  console.log("Waiting for any other migration to finish...");
  await lock.query("SELECT pg_advisory_lock($1)", [MIGRATE_LOCK]);
  const journal: JournalEntry[] = JSON.parse(
    readFileSync("./drizzle/meta/_journal.json", "utf8"),
  ).entries;
  const before = await appliedMigrations();
  await migrate(drizzle({ client: pool }), { migrationsFolder: "./drizzle" });
  console.log(`Done. ${migrationReport(journal, before, await appliedMigrations())}`);
} finally {
  await lock.query("SELECT pg_advisory_unlock($1)", [MIGRATE_LOCK]).catch(() => {});
  lock.release();
  await pool.end();
}

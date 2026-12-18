// Runs every pending migration on the live database, after `next build` on Vercel's production build
// (see "build" in package.json). Does nothing anywhere else. A failed migration fails the deploy, so
// the version already live keeps running. Migrate the dev branch by hand: npx drizzle-kit migrate.
import { existsSync } from "node:fs";
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";
import { migrateUrl } from "./migrate-target.mts";
import { describeDatabase } from "./reset-target.mts";

const url = migrateUrl(process.env, existsSync(".env.local"));
if (!url) {
  console.log("Not a Vercel production build: skipping migrations.");
  process.exit(0);
}

const target = describeDatabase(url);
console.log(`Migrating ${target.endpoint} (database ${target.database})...`);
const pool = new Pool({ connectionString: url });
try {
  await migrate(drizzle({ client: pool }), { migrationsFolder: "./drizzle" });
  const r = await pool.query("SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations");
  console.log(`Done. ${r.rows[0].n} migrations applied in total.`);
} finally {
  await pool.end();
}

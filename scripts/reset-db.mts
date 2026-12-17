// Wipes the database in DATABASE_URL and reruns every migration: npm run db:reset.
// Events are append-only (no DELETE or TRUNCATE), so dropping the schemas is the only way to empty it.
// Never run in a build or deploy. It refuses without a terminal, and asks for the Neon endpoint ID.
import { existsSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";
import { describeDatabase, refusal } from "./reset-target.mts";

const TABLES = ["users", "rooms", "tables", "zones", "strains", "phenos", "batches", "events"];

// Checked before .env.local is loaded: `vercel env pull` writes VERCEL=1 into it.
const refused = refusal({
  isTTY: Boolean(process.stdin.isTTY && process.stdout.isTTY),
  env: process.env,
});
if (refused) {
  console.error(`Not resetting. ${refused}`);
  process.exit(1);
}

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Not resetting. DATABASE_URL is not set.");
  process.exit(1);
}

const target = describeDatabase(url);
const pool = new Pool({ connectionString: url });

// Rows per table, or "no table" where it's missing, e.g. after a reset that failed halfway.
async function counts(): Promise<string[]> {
  const lines: string[] = [];
  for (const name of TABLES) {
    const exists = await pool.query("SELECT to_regclass($1) AS t", [`public.${name}`]);
    if (!exists.rows[0].t) {
      lines.push(`  ${name}: no table`);
      continue;
    }
    const r = await pool.query(`SELECT count(*)::int AS n FROM "${name}"`);
    lines.push(`  ${name}: ${r.rows[0].n}`);
  }
  return lines;
}

try {
  console.log("This wipes every row in this database and reruns all migrations:\n");
  console.log(`  Endpoint: ${target.endpoint}`);
  console.log(`  Host:     ${target.host}`);
  console.log(`  Database: ${target.database}`);
  console.log(`  User:     ${target.user}\n`);
  console.log("It holds:");
  console.log((await counts()).join("\n"));
  console.log("\nUntil T13c, this is also the live site's database.");
  console.log("To be safe, first make a backup branch of it in the Neon console. Point-in-time restore");
  console.log("only reaches back a short while on the free plan.\n");

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(`Type the endpoint (${target.endpoint}) to wipe it: `)).trim();
  rl.close();
  if (answer !== target.endpoint) {
    console.log("Not the endpoint. Nothing was changed.");
    process.exit(1);
  }

  // One transaction: if any step fails, nothing is dropped.
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DROP SCHEMA IF EXISTS drizzle CASCADE");
    await client.query("DROP SCHEMA public CASCADE");
    await client.query("CREATE SCHEMA public");
    await client.query("GRANT USAGE ON SCHEMA public TO PUBLIC");
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  console.log("\nDropped everything. Running migrations...");

  try {
    await migrate(drizzle({ client: pool }), { migrationsFolder: "./drizzle" });
  } catch (err) {
    console.error("\nA migration failed. The database is empty: run npm run db:reset again.");
    throw err;
  }

  console.log("\nDone. The database now holds:");
  console.log((await counts()).join("\n"));
} finally {
  await pool.end();
}

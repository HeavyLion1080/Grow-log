import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";
import { devUrlRefusal } from "./db/dev-database.mts";

// Next.js loads .env.local for the app; drizzle-kit runs outside Next, so load it here.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// drizzle-kit only runs on a computer, so it only works on the dev branch: a migration must reach
// live through Vercel's production build (scripts/migrate.mts, which doesn't use this file),
// never ahead of its code. Refused before anything connects.
const refused = devUrlRefusal(process.env, "drizzle-kit only runs on the dev branch.");
if (refused) throw new Error(`Not using this database. ${refused}`);

export default defineConfig({
  schema: "./db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});

import { existsSync } from "node:fs";
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { devUrlRefusal, isOnComputer } from "./dev-database.mts";
import * as schema from "./schema";

// Server-side only. Uses Neon's WebSocket Pool (not neon-http) so db.transaction() works.
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

// On a computer the app only runs on the dev branch, so test data never lands in the real grow: under
// `next dev` (NODE_ENV is "development" only there), and under `next start`, since a computer has an
// .env.local and Vercel never does. VERCEL and VERCEL_ENV can't tell: `vercel env pull` writes them
// into .env.local.
// Relative to the working folder, which is the project root under `next dev` and `next start`.
if (isOnComputer(process.env, existsSync(".env.local"))) {
  const refused = devUrlRefusal(
    process.env,
    "On this computer the app only runs on the dev branch: fix DATABASE_URL in .env.local.",
  );
  if (refused) throw new Error(`Not connecting. ${refused}`);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

export const db = drizzle({ client: pool, schema });

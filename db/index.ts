import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { devUrlRefusal } from "./dev-database.mts";
import * as schema from "./schema";

// Server-side only. Uses Neon's WebSocket Pool (not neon-http) so db.transaction() works.
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

// `next dev` only runs on the dev branch, so test data never lands in the real grow. NODE_ENV is
// "development" only under `next dev`, which Vercel never runs. VERCEL and VERCEL_ENV can't tell:
// `vercel env pull` writes them into .env.local. Not checked: `next start` on a computer.
if (process.env.NODE_ENV === "development") {
  const refused = devUrlRefusal(
    process.env,
    "On this computer the app only runs on the dev branch: fix DATABASE_URL in .env.local.",
  );
  if (refused) throw new Error(`Not connecting. ${refused}`);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

export const db = drizzle({ client: pool, schema });

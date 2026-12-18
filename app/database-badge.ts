// Which strip the top of every page shows (T13c10), so test entries and the real grow don't get mixed
// up. Pure, so it can be tested without a server. Worked out from the database the app is connected to
// (DATABASE_URL, the same one db/index.ts uses), never from where it runs alone.
import { databaseEndpoint, devUrlRefusal } from "../db/dev-database.mts";

export type DatabaseBadge = "dev" | "unchecked" | "not-dev";

// Never put the URL or the endpoint in these: they show on every page, the Unlock page included.
export const BADGE_TEXT: Record<DatabaseBadge, string> = {
  dev: "Test database: anything logged here gets wiped.",
  unchecked: "Database not checked: set DEV_DATABASE_ENDPOINT, or fix DATABASE_URL.",
  "not-dev": "Not the test database: entries here may be real.",
};

/** The strip to show, or null for none (the live site). */
export function databaseBadge(env: Record<string, string | undefined>): DatabaseBadge | null {
  // First, so a production build that is somehow on the dev branch still says so.
  if (devUrlRefusal(env, "") === null) return "dev";
  // Vercel's production build is the live site. VERCEL_ENV can't tell on its own (`vercel env pull`
  // writes it into .env.local), but a computer under `npm run dev` never gets here: db/index.ts
  // refuses any database but dev.
  if (env.VERCEL_ENV === "production") return null;
  const url = env.DATABASE_URL?.trim();
  if (!env.DEV_DATABASE_ENDPOINT?.trim() || !url || !databaseEndpoint(url)) return "unchecked";
  return "not-dev";
}

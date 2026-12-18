// Pure helpers for scripts/reset-db.mts, kept apart so they can be tested without a database.

export type DatabaseTarget = {
  host: string;
  // Neon's endpoint ID, e.g. ep-cool-river-123456. The pooled and direct URLs share it.
  endpoint: string;
  database: string;
  user: string;
};

// What the reset will wipe, without the password.
export function describeDatabase(url: string): DatabaseTarget {
  const u = new URL(url);
  const host = u.hostname;
  return {
    host,
    endpoint: host.split(".")[0].replace(/-pooler$/, ""),
    database: decodeURIComponent(u.pathname.replace(/^\//, "")),
    user: decodeURIComponent(u.username),
  };
}

// Why the reset must not run here, or null if it may. It needs someone at a terminal to type the
// confirmation, and never runs in a build or deploy.
// The backup and the restore check use it too, with their own name for what's running.
export function refusal(
  opts: { isTTY: boolean; env: Record<string, string | undefined> },
  what = "The reset",
): string | null {
  if (opts.env.VERCEL) return `This is a Vercel build or deploy. ${what} never runs there.`;
  if (opts.env.CI) return `This is a CI run. ${what} never runs there.`;
  if (!opts.isTTY) return `${what} needs a terminal where you can type the confirmation.`;
  return null;
}

// Why this database must not be wiped or seeded, or null if it's the dev branch. Only the endpoint
// in DEV_DATABASE_ENDPOINT (.env.local) is allowed, so a missing or mistyped value blocks the reset
// instead of letting the live database through. Run it after .env.local is loaded, before connecting.
export function devRefusal(endpoint: string, env: Record<string, string | undefined>): string | null {
  // Copied from the pooled host, it can end in -pooler: same database, so ignore it.
  const dev = env.DEV_DATABASE_ENDPOINT?.trim().toLowerCase().replace(/-pooler$/, "");
  if (!dev) {
    return "DEV_DATABASE_ENDPOINT is not set in .env.local. Set it to the Neon dev branch's endpoint ID (see .env.example).";
  }
  if (endpoint.trim().toLowerCase() !== dev) {
    return `This database (${endpoint}) is not the dev branch (${dev}). Only the dev branch can be reset.`;
  }
  return null;
}

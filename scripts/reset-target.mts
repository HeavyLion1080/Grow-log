// Pure helpers for scripts/reset-db.mts, kept apart so they can be tested without a database.

export type DatabaseTarget = {
  host: string;
  // Neon's endpoint ID, e.g. ep-cool-river-123456. The pooled and direct URLs share it.
  endpoint: string;
  database: string;
  user: string;
};

// What the reset will wipe, without the password. `name` is the setting the URL came from.
// A URL that can't be read throws a plain error: the one from new URL() holds the whole URL, password
// included, and Node would print it, on Vercel into the build log. So it isn't passed on as a cause.
export function describeDatabase(url: string, name = "DATABASE_URL"): DatabaseTarget {
  const target = readTarget(url);
  if (!target) throw new Error(`${name} is not a valid URL.`);
  return target;
}

function readTarget(url: string): DatabaseTarget | null {
  try {
    const u = new URL(url);
    const host = u.hostname;
    // With a slash missing it still parses, but the password ends up in the path.
    if (!host) return null;
    return {
      host,
      endpoint: host.split(".")[0].replace(/-pooler$/, ""),
      database: decodeURIComponent(u.pathname.replace(/^\//, "")),
      user: decodeURIComponent(u.username),
    };
  } catch {
    return null;
  }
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

// Why this database must not be wiped or seeded, or null if it's the dev branch (db/dev-database.mts).
export { devRefusal } from "../db/dev-database.mts";

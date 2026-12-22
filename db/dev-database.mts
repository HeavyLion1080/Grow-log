// Is a database the Neon dev branch? Used by everything that runs on a computer against the database in
// .env.local: the app under `next dev` (db/index.ts), drizzle-kit (drizzle.config.ts), and the reset,
// backup and restore scripts. Pure, so it can be tested without a database.
// An .mts file, so Node loads it as a module from the scripts without guessing (package.json has no "type").

// Neon's endpoint ID from a database URL, e.g. ep-cool-river-123456. The pooled and direct URLs share it.
// Null if the URL can't be read: the error from new URL() would print the whole URL, password included.
export function databaseEndpoint(url: string): string | null {
  let host: string;
  try {
    host = new URL(url.trim()).hostname;
  } catch {
    return null;
  }
  if (!host) return null;
  return host.split(".")[0].replace(/-pooler$/, "");
}

// Why this database must not be used, or null if it's the dev branch. Only the endpoint in
// DEV_DATABASE_ENDPOINT (.env.local) is allowed, so a missing or mistyped value blocks it instead of
// letting the live database through. `onlyDev` ends the message with what the tool won't do.
// Run it after .env.local is loaded, before connecting.
export function devRefusal(
  endpoint: string,
  env: Record<string, string | undefined>,
  onlyDev = "Only the dev branch can be reset.",
): string | null {
  // Copied from the pooled host, it can end in -pooler: same database, so ignore it.
  const dev = env.DEV_DATABASE_ENDPOINT?.trim().toLowerCase().replace(/-pooler$/, "");
  if (!dev) {
    return "DEV_DATABASE_ENDPOINT is not set in .env.local. Set it to the Neon dev branch's endpoint ID (see .env.example).";
  }
  if (endpoint.trim().toLowerCase() !== dev) {
    return `This database (${endpoint}) is not the dev branch (${dev}). ${onlyDev}`;
  }
  return null;
}

// The same check, starting from DATABASE_URL, for tools that don't read the URL themselves.
export function devUrlRefusal(env: Record<string, string | undefined>, onlyDev: string): string | null {
  const url = env.DATABASE_URL?.trim();
  if (!url) return "DATABASE_URL is not set in .env.local. Set it to the Neon dev branch (see .env.example).";
  const endpoint = databaseEndpoint(url);
  if (!endpoint) return "DATABASE_URL in .env.local is not a valid URL.";
  return devRefusal(endpoint, env, onlyDev);
}

// Whether the app must stick to the dev branch: under `next dev`, and on any computer, which has an
// .env.local, also `npm start` after `npm run build` (T13c13). Vercel's builds and servers never
// have .env.local (it's gitignored), so live is unaffected. The same signal as scripts/migrate.mts.
export function isOnComputer(env: Record<string, string | undefined>, hasEnvLocal: boolean): boolean {
  return env.NODE_ENV === "development" || hasEnvLocal;
}

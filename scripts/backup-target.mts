// Pure helpers for scripts/backup-db.mts and scripts/restore-check.mts, kept apart so they can be
// tested without a database or Docker.

export type Connection = {
  host: string;
  port: string;
  // Neon's endpoint ID, e.g. ep-cool-river-123456. The pooled and direct URLs share it.
  endpoint: string;
  database: string;
  user: string;
  password: string;
};

// A pasted connection string, or why it can't be used. The error never contains any part of the
// text, since it holds the password.
export function parseConnection(text: string): { connection: Connection } | { error: string } {
  // Neon's console can copy it as a psql command: psql 'postgresql://...'
  const cleaned = text
    .trim()
    .replace(/^psql\s+/, "")
    .replace(/^['"]|['"]$/g, "");
  let u: URL;
  try {
    u = new URL(cleaned);
  } catch {
    return { error: "That is not a valid connection string. Copy it again from the Neon console." };
  }
  if (u.protocol !== "postgresql:" && u.protocol !== "postgres:") {
    return { error: "That is not a Postgres connection string. It starts with postgresql://." };
  }
  const database = decodeURIComponent(u.pathname.replace(/^\//, ""));
  if (!u.hostname || !u.username || !u.password || !database) {
    return {
      error: "That connection string is missing its host, user, password or database. Copy it again from the Neon console.",
    };
  }
  const host = u.hostname;
  return {
    connection: {
      host,
      port: u.port || "5432",
      endpoint: host.split(".")[0].replace(/-pooler$/, ""),
      database,
      user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password),
    },
  };
}

// pg_dump and pg_restore need a direct connection: Neon's pooler doesn't support them.
export function pooledRefusal(host: string): string | null {
  if (host.split(".")[0].endsWith("-pooler")) {
    return 'That is the pooled connection string (its host has "-pooler"). In the Neon console, turn off "Connection pooling" and copy it again.';
  }
  return null;
}

function devEndpoint(env: Record<string, string | undefined>): string | undefined {
  return env.DEV_DATABASE_ENDPOINT?.trim().toLowerCase().replace(/-pooler$/, "") || undefined;
}

// Why this database isn't backed up, or null if it may be. Backups are of live, and the files are
// named live-..., so the dev branch is refused. Without DEV_DATABASE_ENDPOINT it can't tell.
export function backupRefusal(endpoint: string, env: Record<string, string | undefined>): string | null {
  const dev = devEndpoint(env);
  if (!dev) return "DEV_DATABASE_ENDPOINT is not set in .env.local, so I can't make sure this isn't the dev branch (see .env.example).";
  if (endpoint.trim().toLowerCase() === dev) {
    return "This is the dev branch. Backups are of live: paste main's connection string.";
  }
  return null;
}

// Why a dump must not be restored into this branch, or null if it may. Never into the branch the
// dump came from (live), and never into dev, which only holds test data.
export function restoreRefusal(
  endpoint: string,
  source: string,
  env: Record<string, string | undefined>,
): string | null {
  const target = endpoint.trim().toLowerCase();
  if (target === source.trim().toLowerCase()) {
    return `This is the database the backup came from (${source}). Restore into a new Neon branch instead.`;
  }
  const dev = devEndpoint(env);
  if (!dev) {
    return "DEV_DATABASE_ENDPOINT is not set in .env.local, so I can't make sure this isn't the dev branch (see .env.example).";
  }
  if (target === dev) {
    return "This is the dev branch, which only holds test data. Restore into a new Neon branch instead.";
  }
  return null;
}

// The backup's file name, without extension, in the computer's local time, e.g. live-2026-12-17-143005.
export function backupName(at: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    `live-${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())}-` +
    `${p(at.getHours())}${p(at.getMinutes())}${p(at.getSeconds())}`
  );
}

// Row counts per table and the latest migration, as psql prints them: "name<TAB>value" per line.
export const COUNTS_SQL = `
SELECT n.nspname || '.' || c.relname,
  (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM %I.%I', n.nspname, c.relname), false, true, '')))[1]::text
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind = 'r' AND n.nspname IN ('public', 'drizzle')
UNION ALL
SELECT 'latest migration', coalesce((SELECT hash FROM drizzle.__drizzle_migrations ORDER BY created_at DESC, id DESC LIMIT 1), 'none')
ORDER BY 1`;

export function parsePsqlCounts(output: string): Map<string, string> {
  const counts = new Map<string, string>();
  for (const line of output.split(/\r?\n/)) {
    const [name, value] = line.split("\t");
    if (name && value !== undefined) counts.set(name.trim(), value.trim());
  }
  return counts;
}

// The .counts.txt file saved next to a dump. "source" is the endpoint it was taken from.
export function formatCountsFile(source: string, database: string, at: Date, counts: Map<string, string>): string {
  const lines = [`# Backup of ${source} (database ${database}), taken ${at.toISOString()}`, `source: ${source}`];
  for (const [name, value] of counts) lines.push(`${name}: ${value}`);
  return lines.join("\n") + "\n";
}

export function parseCountsFile(text: string): { source: string; counts: Map<string, string> } | null {
  let source = "";
  const counts = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.startsWith("#")) continue;
    const i = line.lastIndexOf(": ");
    if (i < 0) continue;
    const name = line.slice(0, i).trim();
    const value = line.slice(i + 2).trim();
    if (name === "source") source = value;
    else counts.set(name, value);
  }
  return source ? { source, counts } : null;
}

// One line per difference between the backup and the restored branch. Empty when they match.
export function countDifferences(expected: Map<string, string>, actual: Map<string, string>): string[] {
  const out: string[] = [];
  for (const [name, value] of expected) {
    const got = actual.get(name);
    if (got === undefined) out.push(`${name}: ${value} in the backup, missing after the restore`);
    else if (got !== value) out.push(`${name}: ${value} in the backup, ${got} after the restore`);
  }
  for (const [name, value] of actual) {
    if (!expected.has(name)) out.push(`${name}: not in the backup, ${value} after the restore`);
  }
  return out;
}

// Runs Postgres's own tools (pg_dump, pg_restore, psql) in Docker's postgres:18 image, so their
// version matches Neon's and nothing has to be installed. Used by scripts/backup-db.mts and
// scripts/restore-check.mts. The password goes to Docker as an environment variable by name only,
// so it never shows in the process list or in a command.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { COUNTS_SQL, parsePsqlCounts, type Connection } from "./backup-target.mts";

export const IMAGE = "postgres:18";

// Why Docker can't be used, in one plain line, or null if it's ready.
export function dockerProblem(): string | null {
  // `docker info` hangs while Docker Desktop is starting, or when its engine is stuck.
  const r = spawnSync("docker", ["info", "--format", "{{.ServerVersion}}"], { encoding: "utf8", timeout: 20_000 });
  if (r.error && (r.error as NodeJS.ErrnoException).code === "ETIMEDOUT") {
    return "Docker Desktop isn't answering. Wait until it says it's running (or restart it) and try again.";
  }
  if (r.error) return "Docker isn't installed. Install Docker Desktop and try again.";
  if (r.status !== 0) return "Docker Desktop isn't running. Start it, wait until it says it's running, and try again.";
  return null;
}

// Starts `tool` in the image, connected to the database. stdin is open, so a file can be piped in.
export function runTool(tool: string, args: string[], c: Connection): ChildProcess {
  return spawn(
    "docker",
    [
      "run", "--rm", "-i",
      "-e", "PGPASSWORD",
      "-e", "PGSSLMODE=require",
      IMAGE,
      tool, "-h", c.host, "-p", c.port, "-U", c.user, "-d", c.database,
      ...args,
    ],
    { env: { ...process.env, PGPASSWORD: c.password }, stdio: ["pipe", "pipe", "pipe"] },
  );
}

export function exitOf(child: ChildProcess): Promise<number> {
  return new Promise((resolve) => {
    child.on("error", () => resolve(-1));
    child.on("close", (code) => resolve(code ?? -1));
  });
}

// Row counts per table and the latest migration. Throws with psql's own message if it fails.
export async function countRows(c: Connection): Promise<Map<string, string>> {
  const child = runTool("psql", ["-X", "-A", "-t", "-F", "\t", "-v", "ON_ERROR_STOP=1", "-c", COUNTS_SQL], c);
  child.stdin!.end();
  let out = "";
  let err = "";
  child.stdout!.on("data", (d) => (out += d));
  child.stderr!.on("data", (d) => (err += d));
  const code = await exitOf(child);
  if (code !== 0) throw new Error(`Counting rows failed: ${err.trim() || `psql exited with ${code}`}`);
  return parsePsqlCounts(out);
}

// Asks for a line without showing what's typed or pasted. Ctrl+C stops the script.
export function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    process.stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let text = "";
    const finish = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stdout.write("\n");
    };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\u0003") {
          finish();
          console.log("Stopped. Nothing was changed.");
          process.exit(1);
        }
        if (ch === "\r" || ch === "\n") {
          finish();
          resolve(text);
          return;
        }
        if (ch === "\u007f" || ch === "\b") text = text.slice(0, -1);
        // Other control characters, e.g. the \x16 an old console sends for Ctrl+V.
        else if (ch >= " ") text += ch;
      }
    };
    stdin.on("data", onData);
  });
}

export function printCounts(counts: Map<string, string>): void {
  for (const [name, value] of counts) console.log(`  ${name}: ${value}`);
}

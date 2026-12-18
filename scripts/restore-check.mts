// Proves a backup can be restored: npm run db:restore-check backups/live-....dump
// Restores the dump into a throwaway Neon branch, then compares its rows and latest migration with
// the .counts.txt saved next to the dump. Never restores into the database the dump came from (live)
// or into dev. Runs pg_restore in Docker (scripts/docker-pg.mts) as one transaction, so if anything
// fails, the branch is left as it was. See "Backups" in CLAUDE.md.
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { countDifferences, parseConnection, parseCountsFile, pooledRefusal, restoreRefusal } from "./backup-target.mts";
import { askHidden, countRows, dockerProblem, exitOf, printCounts, runTool } from "./docker-pg.mts";
import { refusal } from "./reset-target.mts";

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

// Checked before .env.local is loaded: `vercel env pull` writes VERCEL=1 into it.
const refused = refusal(
  { isTTY: Boolean(process.stdin.isTTY && process.stdout.isTTY), env: process.env },
  "The restore check",
);
if (refused) stop(`Nothing restored. ${refused}`);

const dumpPath = process.argv[2];
if (!dumpPath || !dumpPath.endsWith(".dump")) {
  stop("Nothing restored. Name the backup: npm run db:restore-check backups/live-YYYY-MM-DD-HHmmss.dump");
}
if (!existsSync(dumpPath)) stop(`Nothing restored. ${dumpPath} doesn't exist.`);
const countsPath = dumpPath.replace(/\.dump$/, ".counts.txt");
if (!existsSync(countsPath)) stop(`Nothing restored. ${countsPath} is missing, so there's nothing to compare against.`);
const backup = parseCountsFile(readFileSync(countsPath, "utf8"));
if (!backup) stop(`Nothing restored. ${countsPath} doesn't say which database it came from.`);

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const docker = dockerProblem();
if (docker) stop(`Nothing restored. ${docker}`);

console.log(`Backup of ${backup.source}. In the Neon console, make a new branch from main to restore it`);
console.log('into (e.g. restore-check), and paste its connection string with "Connection pooling" turned off.');
console.log("Only a branch you just made for this, never a backup branch. The string isn't shown or saved.");
const parsed = parseConnection(await askHidden("Connection string: "));
if ("error" in parsed) stop(`Nothing restored. ${parsed.error}`);
const c = parsed.connection;
const pooled = pooledRefusal(c.host);
if (pooled) stop(`Nothing restored. ${pooled}`);
const wrongBranch = restoreRefusal(c.endpoint, backup.source, process.env);
if (wrongBranch) stop(`Nothing restored. ${wrongBranch}`);

console.log("\nThis replaces every table in this branch with the backup:\n");
console.log(`  Endpoint: ${c.endpoint}`);
console.log(`  Host:     ${c.host}`);
console.log(`  Database: ${c.database}`);
console.log(`  User:     ${c.user}\n`);
const rl = createInterface({ input: process.stdin, output: process.stdout });
const answer = (await rl.question(`Type the endpoint (${c.endpoint}) to restore into it: `)).trim();
rl.close();
if (answer !== c.endpoint) stop("Not the endpoint. Nothing was changed.");

// Counted first, so a failed restore can show the branch is as it was.
let before: Map<string, string> | null = null;
try {
  before = await countRows(c);
} catch {
  // An empty branch has no drizzle schema yet: nothing to compare.
}

console.log("\nRestoring (the first run downloads the postgres:18 image)...");
const child = runTool(
  "pg_restore",
  ["--single-transaction", "--exit-on-error", "--clean", "--if-exists", "--no-owner", "--no-privileges"],
  c,
);
createReadStream(dumpPath).pipe(child.stdin!);
let errors = "";
child.stderr!.on("data", (d) => (errors += d));
const code = await exitOf(child);
if (code !== 0) {
  console.error(`\nThe restore failed. pg_restore: ${errors.trim() || `it exited with ${code}`}`);
  if (before) {
    try {
      const changed = countDifferences(before, await countRows(c));
      if (changed.length === 0) console.error("\nThe branch is unchanged: every count and the latest migration are as before.");
      else console.error(`\nThe branch changed:\n  ${changed.join("\n  ")}`);
    } catch (err) {
      console.error(`\nCouldn't count the branch's rows after the failure. ${(err as Error).message}`);
    }
  }
  process.exit(1);
}

let restored: Map<string, string>;
try {
  restored = await countRows(c);
} catch (err) {
  stop(`\nThe restore worked, but counting its rows failed. ${(err as Error).message}`);
}
console.log("\nRestored. The branch now holds:");
printCounts(restored);
const differences = countDifferences(backup.counts, restored);
if (differences.length > 0) {
  console.log("\nThese don't match the backup:");
  for (const line of differences) console.log(`  ${line}`);
  process.exit(1);
}
console.log("\nEvery count and the latest migration match the backup. Delete the branch in the Neon console when you're done.");

// Saves a dump of the live database to backups/: npm run db:backup. See "Backups" in CLAUDE.md.
// Asks for live's direct connection string at a hidden prompt, so it's never saved in .env.local or
// any file. Runs pg_dump in Docker (scripts/docker-pg.mts). The dump is written to a .partial file
// and only renamed to .dump if pg_dump succeeds, so a failed backup never looks like a good one.
// Row counts go next to it in a .counts.txt file, for the restore check to compare against.
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { finished } from "node:stream/promises";
import {
  backupName,
  backupRefusal,
  formatCountsFile,
  parseConnection,
  pooledRefusal,
} from "./backup-target.mts";
import { askHidden, countRows, dockerProblem, exitOf, printCounts, runTool } from "./docker-pg.mts";
import { refusal } from "./reset-target.mts";

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

// Checked before .env.local is loaded: `vercel env pull` writes VERCEL=1 into it.
const refused = refusal(
  { isTTY: Boolean(process.stdin.isTTY && process.stdout.isTTY), env: process.env },
  "The backup",
);
if (refused) stop(`No backup made. ${refused}`);

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const docker = dockerProblem();
if (docker) stop(`No backup made. ${docker}`);

console.log("Paste live's connection string from the Neon console (Branches > main > Connect),");
console.log('with "Connection pooling" turned off. It isn\'t shown or saved.');
const parsed = parseConnection(await askHidden("Connection string: "));
if ("error" in parsed) stop(`No backup made. ${parsed.error}`);
const c = parsed.connection;
const pooled = pooledRefusal(c.host);
if (pooled) stop(`No backup made. ${pooled}`);
const notLive = backupRefusal(c.endpoint, process.env);
if (notLive) stop(`No backup made. ${notLive}`);

console.log(`\n  Endpoint: ${c.endpoint}`);
console.log(`  Host:     ${c.host}`);
console.log(`  Database: ${c.database}`);
console.log(`  User:     ${c.user}\n`);

const rl = createInterface({ input: process.stdin, output: process.stdout });
const answer = (await rl.question("Back up this database? (y/n) ")).trim().toLowerCase();
rl.close();
if (answer !== "y" && answer !== "yes") stop("No backup made.");

const at = new Date();
const name = backupName(at);
const dir = "backups";
mkdirSync(dir, { recursive: true });
const dumpPath = join(dir, `${name}.dump`);
const partialPath = `${dumpPath}.partial`;
const countsPath = join(dir, `${name}.counts.txt`);
if (existsSync(dumpPath)) stop(`No backup made. ${dumpPath} already exists: wait a second and try again.`);

console.log(`Dumping into ${dumpPath} (the first run downloads the postgres:18 image)...`);
const child = runTool("pg_dump", ["--format=custom"], c);
child.stdin!.end();
const file = createWriteStream(partialPath);
child.stdout!.pipe(file);
let errors = "";
child.stderr!.on("data", (d) => (errors += d));

const cleanUp = () => rmSync(partialPath, { force: true });
process.on("SIGINT", () => {
  child.kill();
  cleanUp();
  console.error("\nStopped. No backup made.");
  process.exit(1);
});

const [code] = await Promise.all([exitOf(child), finished(file).catch(() => undefined)]);
if (code !== 0 || !existsSync(partialPath) || statSync(partialPath).size === 0) {
  cleanUp();
  stop(`\nNo backup made. pg_dump failed: ${errors.trim() || `it exited with ${code}`}`);
}
renameSync(partialPath, dumpPath);
console.log(`Saved ${dumpPath} (${Math.ceil(statSync(dumpPath).size / 1024)} KB).`);

try {
  const counts = await countRows(c);
  writeFileSync(countsPath, formatCountsFile(c.endpoint, c.database, at, counts));
  console.log(`\nRows in the backup, saved in ${countsPath}:`);
  printCounts(counts);
  console.log("\nCounted right after the dump: if something was logged in between, a count can be off by that.");
} catch (err) {
  console.error(`\nThe dump is saved, but the row counts aren't. ${(err as Error).message}`);
  process.exit(1);
}

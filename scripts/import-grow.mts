// One-time import of the T14 entry sheet (T14a): npm run db:import -- backups/<file>.xlsx [--save]
// See CLAUDE.md. Run it yourself in a terminal: dev first, then live.
//
// Without --save it's a dry run: it checks the sheet and the database and shows what would be
// added, in a read-only transaction. With --save it saves everything in one transaction, after the
// endpoint ID is typed, so a failure leaves nothing behind. It refuses unless the database holds only
// the proof room, its first table and the default user, so a second run can't add duplicates.
//
// The connection string is asked for at a hidden prompt and never saved or printed. DATABASE_URL in
// .env.local is never read: only DEV_DATABASE_ENDPOINT, to say whether this is the dev branch.
// --fail-before-commit (dev only) fails after every insert, to show that nothing is kept.
import { existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { parseEnv } from "node:util";
import { Pool } from "@neondatabase/serverless";
import { asc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "../db/schema.ts";
import { DEFAULT_USER_ID, rooms, tables, users, zones } from "../db/schema.ts";
import {
  dayNumber,
  isStageStartEstimated,
  stageDayLabel,
  stagePeriods,
  stageStartedAt,
} from "../app/batches/day-counter.ts";
import { dayIn } from "../app/batches/event-time.ts";
import type { ExistingEvent } from "../app/batches/existing-steps.ts";
import { insertBatches } from "../app/batches/new-batches.ts";
import type { Transaction } from "../app/batches/saved-events.ts";
import { insertRoom, insertTable } from "../app/rooms/new-room.ts";
import { gridOf } from "../app/rooms/zone-labels.ts";
import { insertStrain } from "../app/strains/new-strain.ts";
import { databaseReason } from "./database-error.mts";
import { COUNTS_SQL, parseConnection, pooledRefusal, type Connection } from "./backup-target.mts";
import { askHidden } from "./docker-pg.mts";
import {
  type Clock,
  type Counts,
  emptyProblems,
  type ImportPlan,
  nameKey,
  planImport,
  proofRoomProblem,
  testFileRefusal,
} from "./import-plan.mts";
import { refusal } from "./reset-target.mts";
import { readXlsx } from "./xlsx.mts";

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

/** Thrown on purpose inside the transaction, so it rolls back. */
class Stop extends Error {}

const refused = refusal(
  { isTTY: Boolean(process.stdin.isTTY && process.stdout.isTTY), env: process.env },
  "The import",
);
if (refused) stop(`Nothing imported. ${refused}`);

const args = process.argv.slice(2);
const save = args.includes("--save");
const failBeforeCommit = args.includes("--fail-before-commit");
const unknown = args.filter((a) => a.startsWith("--") && a !== "--save" && a !== "--fail-before-commit");
const files = args.filter((a) => !a.startsWith("--"));
if (unknown.length > 0) stop(`Nothing imported. Unknown option: ${unknown.join(", ")}`);
if (files.length !== 1 || !files[0].toLowerCase().endsWith(".xlsx")) {
  stop("Nothing imported. Name the sheet: npm run db:import -- backups/<file>.xlsx [--save]");
}
if (failBeforeCommit && !save) stop("Nothing imported. --fail-before-commit only goes with --save.");
const file = files[0];
if (!existsSync(file)) stop(`Nothing imported. ${file} doesn't exist.`);

// Never DATABASE_URL: if app code that uses db/index.ts were ever loaded by mistake, it should fail
// instead of quietly using the dev branch.
delete process.env.DATABASE_URL;
const devEndpoint = existsSync(".env.local")
  ? parseEnv(readFileSync(".env.local", "utf8")).DEV_DATABASE_ENDPOINT?.trim().toLowerCase().replace(/-pooler$/, "")
  : undefined;

const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const clock: Clock = { today: dayIn(timeZone, new Date()), timeZone };

// The sheet first, so its problems show before anything is asked.
let plan: ImportPlan;
let warnings: string[];
try {
  const result = planImport(readXlsx(readFileSync(file)), clock);
  if (!result.plan) {
    console.error(`\nNothing imported. The sheet has ${result.problems.length} problem${result.problems.length === 1 ? "" : "s"}:\n`);
    for (const p of result.problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  plan = result.plan;
  warnings = result.warnings;
} catch (err) {
  stop(`Nothing imported. Couldn't read ${file}: ${(err as Error).message}`);
}
console.log(`Read ${file}. Time zone ${timeZone}, today ${clock.today}.`);

console.log("\nPaste the connection string from the Neon console (Branches > the branch > Connect),");
console.log('with "Connection pooling" turned off. It isn\'t shown or saved.');
const parsed = parseConnection(await askHidden("Connection string: "));
if ("error" in parsed) stop(`Nothing imported. ${parsed.error}`);
const c = parsed.connection;
const pooled = pooledRefusal(c.host);
if (pooled) stop(`Nothing imported. ${pooled}`);
const isDev = devEndpoint !== undefined && c.endpoint.toLowerCase() === devEndpoint;
if (!devEndpoint) {
  stop("Nothing imported. DEV_DATABASE_ENDPOINT is not set in .env.local, so I can't tell dev from live (see .env.example).");
}
if (failBeforeCommit && !isDev) stop("Nothing imported. --fail-before-commit only runs on the dev branch.");
const testCopy = testFileRefusal(file, isDev);
if (testCopy) stop(`Nothing imported. ${testCopy}`);

console.log(`\n  Endpoint: ${c.endpoint}   ${isDev ? "(the dev branch)" : "(NOT the dev branch)"}`);
console.log(`  Host:     ${c.host}`);
console.log(`  Database: ${c.database}`);
console.log(`  User:     ${c.user}\n`);

if (save) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(`Type the endpoint (${c.endpoint}) to save the import into it: `)).trim();
  rl.close();
  if (answer !== c.endpoint) stop("Not the endpoint. Nothing was saved.");
}

function connectionString({ user, password, host, port, database }: Connection): string {
  const e = encodeURIComponent;
  return `postgresql://${e(user)}:${e(password)}@${host}:${port}/${e(database)}?sslmode=require`;
}

const pool = new Pool({ connectionString: connectionString(c) });
const db = drizzle({ client: pool, schema });

/** Rows in every table, from the same query the backup uses. */
async function countTables(tx: Transaction): Promise<Map<string, number>> {
  const result = await tx.execute(sql.raw(COUNTS_SQL));
  const counts = new Map<string, number>();
  for (const row of result.rows as Record<string, unknown>[]) {
    const [name, value] = Object.values(row).map(String);
    if (name !== "latest migration") counts.set(name, Number(value));
  }
  return counts;
}

/** The proof room, its table and that table's zones, or why the database can't take the import. */
async function readProofRoom(tx: Transaction) {
  const counts = await countTables(tx);
  const problems = emptyProblems(counts);
  const [user] = await tx.select({ id: users.id }).from(users);
  if (counts.get("public.users") === 1 && user?.id !== DEFAULT_USER_ID) {
    problems.push("The one user isn't the app's default user.");
  }
  if (problems.length > 0) return { counts, problems };

  const [room] = await tx.select().from(rooms);
  const [table] = await tx.select().from(tables).where(eq(tables.roomId, room.id));
  if (!table) return { counts, problems: ["The proof room's table isn't in that room."] };
  const tableZones = await tx
    .select({ id: zones.id, label: zones.label })
    .from(zones)
    .where(eq(zones.tableId, table.id))
    .orderBy(asc(zones.label));
  if (tableZones.length !== counts.get("public.zones")) {
    return { counts, problems: ["Some zones aren't on the proof room's table."] };
  }
  const grid = gridOf(tableZones.map((z) => z.label));
  const mismatch = proofRoomProblem(plan, { room, table: { name: table.name, grid } });
  if (mismatch) return { counts, problems: [mismatch] };
  return { counts, problems: [], room, table, zones: tableZones, grid: grid! };
}

function stageNow(events: ExistingEvent[]): string {
  const stage = stagePeriods(events).at(-1)?.stage;
  const startedAt = stageStartedAt(events);
  if (!stage) return "no stage";
  if (!startedAt) return `${stage} (start date unknown)`;
  const label = stageDayLabel(stage, dayNumber(startedAt, clock));
  return isStageStartEstimated(events) ? `${label}, estimated` : label;
}

function printPlan(proof: { name: string; table: string; zones: number }) {
  const { counts } = plan;
  console.log(`Proof room: ${proof.name} · ${proof.table} matches the sheet and is reused.\n`);
  console.log("Would add:");
  console.log(`  ${counts.rooms - 1} room${counts.rooms - 1 === 1 ? "" : "s"}, ${counts.tables - 1} tables and ${counts.zones - proof.zones} zones (${counts.zones} zones in all, with the proof room's)`);
  console.log(`  ${counts.strains} strains, ${counts.phenos} phenos`);
  console.log(`  ${counts.batches} batches with ${counts.plants} plants (${counts.mothers} mother batches)`);
  console.log(`  ${counts.events} events, ${counts.estimated} of them estimated`);

  console.log("\nSeed pops (from \"Sown together\"):");
  if (plan.seedPops.length === 0) console.log("  none");
  for (const pop of plan.seedPops) console.log(`  ${pop.name}: ${pop.strain}, ${pop.rows.length} plants`);

  console.log("\nBy stage, as the app will show them today:");
  const byStage = new Map<string, string[]>();
  for (const b of plan.batches) {
    const stage = stagePeriods(b.events).at(-1)?.stage ?? "no stage";
    byStage.set(stage, [...(byStage.get(stage) ?? []), stageNow(b.events)]);
  }
  for (const [stage, labels] of byStage) {
    const distinct = [...new Set(labels)];
    console.log(`  ${stage}: ${labels.length} batches, ${distinct.join("; ")}`);
  }

  console.log("\nEach pheno:");
  for (const strain of plan.strains) {
    for (const { number } of strain.phenoRows) {
      const mine = plan.batches.filter((b) => nameKey(b.strain) === nameKey(strain.name) && b.phenoNumber === number);
      const list = mine.map((b) => `${b.label} (${b.room} · ${b.table} · ${b.zone}, ${stageNow(b.events)})`);
      console.log(`  ${strain.name} #${number}: ${list.join("  |  ") || "no batch"}`);
    }
  }

  printTotals("sheet's Totals tab", "this import", (key) => counts[key]);

  if (warnings.length > 0) {
    console.log(`\n${warnings.length} warning${warnings.length === 1 ? "" : "s"} (these don't stop the import):`);
    for (const w of warnings) console.log(`  - ${w}`);
  }
}

function printTotals(left: string, right: string, value: (key: keyof Counts) => number) {
  console.log(`\nThe ${left} against ${right}:`);
  for (const key of Object.keys(plan.totals) as (keyof Counts)[]) {
    const expected = plan.totals[key]!;
    const got = value(key);
    console.log(`  ${key.padEnd(8)} ${String(expected).padStart(5)} ${String(got).padStart(5)}   ${expected === got ? "same" : "DIFFERENT"}`);
  }
}

/** Saves everything in the plan. The proof room and its table are reused, with their zones. */
type ProofRoom = Awaited<ReturnType<typeof readProofRoom>>;

async function saveAll(tx: Transaction, proof: ProofRoom) {
  const zoneIds = new Map<string, string>();
  const zoneKey = (room: string, table: string, label: string) => `${nameKey(room)}|${nameKey(table)}|${label}`;
  const keep = (room: string, table: string, made: { id: string; label: string }[]) => {
    for (const z of made) zoneIds.set(zoneKey(room, table, z.label), z.id);
  };

  for (const room of plan.rooms) {
    const isProof = nameKey(room.name) === nameKey(proof.room!.name);
    let roomId: string;
    let tablesLeft = room.tables;
    if (isProof) {
      roomId = proof.room!.id;
      keep(room.name, proof.table!.name, proof.zones!);
      tablesLeft = room.tables.filter((t) => nameKey(t.name) !== nameKey(proof.table!.name));
    } else {
      roomId = crypto.randomUUID();
      const [first, ...rest] = room.tables;
      const made = await insertRoom(tx, { id: roomId, name: room.name, type: room.type }, first);
      keep(room.name, first.name, made.zones);
      tablesLeft = rest;
    }
    for (const table of tablesLeft) {
      const made = await insertTable(tx, roomId, table);
      keep(room.name, table.name, made.zones);
    }
  }

  const phenoIds = new Map<string, Map<number, string>>();
  for (const strain of plan.strains) {
    const { phenoRows, ...fields } = strain;
    phenoIds.set(nameKey(strain.name), await insertStrain(tx, { id: crypto.randomUUID(), ...fields }, phenoRows));
  }

  const popIds = new Map(plan.seedPops.map((p) => [p.key, crypto.randomUUID()]));
  let saved = 0;
  for (const b of plan.batches) {
    const phenoId = phenoIds.get(nameKey(b.strain))?.get(b.phenoNumber);
    const zoneId = zoneIds.get(zoneKey(b.room, b.table, b.zone));
    if (!phenoId || !zoneId) throw new Stop(`Batches row ${b.row} (${b.label}): couldn't find its pheno or zone.`);
    await insertBatches(
      tx,
      [
        {
          id: crypto.randomUUID(),
          phenoId,
          label: b.label,
          startingPlantCount: b.plantCount,
          isMother: b.isMother,
          seedPopId: b.seedPop ? popIds.get(b.seedPop) : undefined,
        },
      ],
      zoneId,
      b.events,
    );
    saved++;
    if (saved % 10 === 0 || saved === plan.batches.length) {
      process.stdout.write(`\r  Saved ${saved} of ${plan.batches.length} batches...`);
    }
  }
  process.stdout.write("\n");
}

const outcome = { saved: false };
try {
  await db.transaction(async (tx) => {
    // A dry run can't save anything: Postgres refuses every write in a read-only transaction.
    if (!save) await tx.execute(sql`SET TRANSACTION READ ONLY`);
    // Saving locks the proof room first, so an import started at the same time waits, then refuses.
    else await tx.select({ id: rooms.id }).from(rooms).for("update");

    const proof = await readProofRoom(tx);
    console.log("In the database now:");
    for (const [name, n] of proof.counts) if (name.startsWith("public.")) console.log(`  ${name.slice(7)}: ${n}`);
    console.log("");
    if (proof.problems.length > 0) {
      throw new Stop(
        `This database can only take the import if it holds nothing but the proof room and its first table:\n${proof.problems.map((p) => `  - ${p}`).join("\n")}`,
      );
    }
    printPlan({ name: proof.room!.name, table: proof.table!.name, zones: proof.zones!.length });
    if (!save) return;

    console.log("\nSaving, all in one transaction...");
    await saveAll(tx, proof);

    const after = await countTables(tx);
    const expected: Record<string, number> = {
      "public.rooms": plan.counts.rooms,
      "public.tables": plan.counts.tables,
      "public.zones": plan.counts.zones,
      "public.strains": plan.counts.strains,
      "public.phenos": plan.counts.phenos,
      "public.batches": plan.counts.batches,
      "public.events": plan.counts.events,
    };
    const off = Object.entries(expected).filter(([name, n]) => after.get(name) !== n);
    if (off.length > 0) {
      throw new Stop(`The counts after saving don't add up: ${off.map(([n, v]) => `${n.slice(7)} ${after.get(n)}, expected ${v}`).join("; ")}.`);
    }
    // Guesses were counted back from today, so they'd be a day off after midnight.
    if (dayIn(timeZone, new Date()) !== clock.today) {
      throw new Stop("It's a new day since the import started, so guessed dates would be a day off. Run it again.");
    }
    if (failBeforeCommit) throw new Stop("Failed on purpose before saving (--fail-before-commit).");
    printTotals("sheet's Totals tab", "the database", (key) =>
      key === "plants" || key === "mothers" ? plan.counts[key] : (after.get(`public.${key}`) ?? 0),
    );
    outcome.saved = true;
  });
} catch (err) {
  await pool.end();
  const message = err instanceof Stop ? err.message : `The database refused it: ${databaseReason(err)}`;
  stop(`\n${message}\n\nNothing was saved.`);
}
await pool.end();

if (outcome.saved) {
  console.log("\nSaved. Check the app now: the home page, a few batch pages and the rooms page.");
} else {
  console.log("\nDry run: nothing was saved. Add --save to import it.");
}

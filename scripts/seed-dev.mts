// Fills an empty dev branch with a sample grow (T13c2): npm run db:seed, right after npm run db:reset.
// The sample is in seed-plan.mts. See CLAUDE.md.
//
// It only runs on the Neon dev branch (DEV_DATABASE_ENDPOINT) and only if that holds nothing but the
// default user, so a second run can't add duplicates. Everything is saved in one transaction, after
// reading every batch back and checking its stage, day number, zone and plants.
//
// npm run db:seed -- --fail-before-commit fails after every insert, to show that nothing is kept.
import { existsSync } from "node:fs";
import { Pool } from "@neondatabase/serverless";
import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "../db/schema.ts";
import { batches, DEFAULT_USER_ID, eventPlants, events, eventTags, huntBatches, hunts, type NewReading, phenoDecisions, plantMarks, plantPlaces, plants, readings, recipeProducts, recipes, reservoirFills, reservoirs, chores, choreChecks, roomLights, rooms, roomTargets, tableReservoirs, tables, tablePrograms, programs, programSteps, programChecks, waterings, runs, schedules, scheduleTasks, scheduleTaskVersions, taskChecks, users, zones } from "../db/schema.ts";
import { dayIn } from "../app/batches/event-time.ts";
import type { Transaction } from "../app/batches/saved-events.ts";
import { insertRoom, insertTable } from "../app/rooms/new-room.ts";
import { activeEvents } from "../app/batches/batch-status.ts";
import { dayRangeTime, fToC } from "../app/rooms/readings.ts";
import { zoneName } from "../app/rooms/zone-names.ts";
import { addPlants } from "../app/plants/new-plants.ts";
import { insertStrain } from "../app/strains/new-strain.ts";
import { COUNTS_SQL } from "./backup-target.mts";
import { databaseReason } from "./database-error.mts";
import { describeDatabase, devRefusal, refusal } from "./reset-target.mts";
import {
  buildSeed,
  dayAgo,
  DECIDED,
  notEmptyProblems,
  PAST_RUN,
  readOptions,
  LIGHTS, WATERING, PROGRAMS, READINGS, RECIPES, RESERVOIRS, TARGETS,
  ROOMS,
  RUN,
  SAMPLE_HUNT,
  SCHEDULE,
  type SeedBatch,
  seedProblems,
  STRAINS,
} from "./seed-plan.mts";

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

/** Thrown on purpose inside the transaction, so it rolls back. */
class Stop extends Error {}

// Checked before .env.local is loaded: `vercel env pull` writes VERCEL=1 into it. Nothing is typed,
// so it doesn't need a terminal.
const refused = refusal({ isTTY: true, env: process.env }, "The seed");
if (refused) stop(`Nothing saved. ${refused}`);
const options = readOptions(process.argv.slice(2), process.env);
if (options.error !== undefined) stop(`Nothing saved. ${options.error}`);

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const url = process.env.DATABASE_URL;
if (!url) stop("Nothing saved. DATABASE_URL is not set.");
const target = describeDatabase(url);
const notDev = devRefusal(target.endpoint, process.env, "Only the dev branch can be seeded.");
if (notDev) stop(`Nothing saved. ${notDev}`);

const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const clock = { today: dayIn(timeZone, new Date()), timeZone };
const plan = buildSeed(clock);

const pool = new Pool({ connectionString: url });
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

/** Saves the rooms, and returns their IDs by name and each zone's ID by its full name. */
async function saveRooms(tx: Transaction) {
  const roomIds = new Map<string, string>();
  const zoneIds = new Map<string, string>();
  for (const { name, type, tables, isHidden } of ROOMS) {
    const roomId = crypto.randomUUID();
    roomIds.set(name, roomId);
    const [first, ...rest] = tables;
    const made = [{ table: first.name, zones: (await insertRoom(tx, { id: roomId, name, type }, first)).zones }];
    for (const table of rest) {
      made.push({ table: table.name, zones: (await insertTable(tx, roomId, table)).zones });
    }
    for (const { table, zones } of made) {
      for (const z of zones) zoneIds.set(zoneName(name, table, z.label), z.id);
    }
    for (const { name: table, own = {} } of tables) {
      for (const [spot, ownLabel] of Object.entries(own)) {
        await tx.update(zones).set({ ownLabel }).where(eq(zones.id, zoneIds.get(zoneName(name, table, spot))!));
      }
    }
    // The default is the transaction's start, the same for every room, and pages sort rooms by it.
    await tx.update(rooms).set({ createdAt: sql`clock_timestamp()`, hiddenAt: isHidden ? new Date() : null }).where(eq(rooms.id, roomId));
  }
  return { roomIds, zoneIds };
}

async function saveBatches(
  tx: Transaction,
  list: SeedBatch[],
  phenoIds: Map<string, Map<number, string>>,
  zoneIds: Map<string, string>,
) {
  await tx.insert(batches).values(
    list.map((b) => {
      const phenoId = phenoIds.get(b.strain)?.get(b.pheno);
      if (!phenoId) throw new Stop(`${b.label}: no pheno #${b.pheno} on ${b.strain}.`);
      return {
        id: b.id,
        phenoId,
        label: b.label,
        startingPlantCount: b.plants,
        isMother: b.isMother,
        motherBatchId: b.motherBatchId,
        seedPopId: b.seedPopId,
        splitEventId: b.splitEventId,
      };
    }),
  );
  // Every batch's first event, then every second one, and so on. Each insert gets a later
  // createdAt, so events at the exact same time sort in the order they were logged.
  const most = Math.max(...list.map((b) => b.events.length));
  for (let i = 0; i < most; i++) {
    await tx.insert(events).values(
      list.flatMap((b) =>
        b.events.slice(i, i + 1).map(({ zone, ...event }) => {
          const zoneId = zone === null ? null : zoneIds.get(zone);
          if (zoneId === undefined) throw new Stop(`${b.label}: no zone called ${zone}.`);
          return { ...event, zoneId, batchId: b.id, userId: DEFAULT_USER_ID, createdAt: sql`clock_timestamp()` };
        }),
      ),
    );
  }
}

/**
 * Plant IDs (T320) for the batches with one steady plant count, but not for "Rooted cuts", like a batch
 * from before plants had IDs. In "Fixed flip", one plant is in the back left and shorter, with a note.
 */
async function savePlants(tx: Transaction, list: SeedBatch[]) {
  const isSteady = (b: SeedBatch) => !b.splitEventId && !b.events.some((e) => e.type === "loss" || e.type === "split");
  await addPlants(tx, list.filter((b) => isSteady(b) && b.label !== "Rooted cuts").map((b) => ({ batchId: b.id, count: b.plants })));
  const batch = list.find((b) => b.label === "Fixed flip")!;
  const [plant] = await tx.select().from(plants).where(eq(plants.batchId, batch.id)).orderBy(asc(plants.code)).limit(1);
  const [{ zoneId }] = await tx.select({ zoneId: events.zoneId }).from(events).where(sql`${events.batchId} = ${batch.id} AND ${events.zoneId} IS NOT NULL`).orderBy(desc(events.occurredAt), desc(events.createdAt)).limit(1);
  await tx.insert(plantPlaces).values({ plantId: plant.id, batchId: batch.id, spot: 1, zoneId, userId: DEFAULT_USER_ID });
  await tx.insert(plantMarks).values({ id: crypto.randomUUID(), plantId: plant.id, batchId: batch.id, what: "height", isMore: false, heightCm: 60.96, notes: "Farthest from the light.", seenAt: batch.events.at(-1)!.occurredAt, userId: DEFAULT_USER_ID });
  await tx.insert(eventPlants).values({ eventId: batch.events.findLast((e) => e.type === "note")!.id, plantId: plant.id });
}

/** Which tags each note has (T61), once the notes are saved. */
async function saveTags(tx: Transaction, list: SeedBatch[]) {
  await tx.insert(eventTags).values(
    list.flatMap((b) => b.events.flatMap((e) => e.tagIds.map((tagId) => ({ eventId: e.id, tagId })))),
  );
}

async function saveReadings(tx: Transaction, roomIds: Map<string, string>) {
  await tx.insert(readings).values(
    READINGS.flatMap(({ room, ago, tempF, humidity, highF, highHumidity }): NewReading[] => {
      const day = dayAgo(clock, ago);
      const common = { roomId: roomIds.get(room)!, userId: DEFAULT_USER_ID };
      const low = { ...common, tempC: fToC(tempF), humidity };
      if (highF === undefined) {
        return [{ ...low, id: crypto.randomUUID(), kind: "spot", takenAt: new Date(`${day}T18:00:00Z`) }];
      }
      const takenAt = dayRangeTime(day)!;
      return [
        { ...low, id: crypto.randomUUID(), kind: "day_low", takenAt },
        { ...common, id: crypto.randomUUID(), kind: "day_high", takenAt, tempC: fToC(highF), humidity: highHumidity },
      ];
    }),
  );
}

/** The recipes, and the reservoirs with their readings, fills and what they fed from when (T20, T23). */
async function saveReservoirs(tx: Transaction, roomIds: Map<string, string>) {
  const allTables = await tx.select().from(tables);
  const recipeIds = new Map(RECIPES.map((r) => [r.name, crypto.randomUUID()]));
  await tx.insert(recipes).values(
    RECIPES.map((r) => ({ id: recipeIds.get(r.name)!, name: r.name, hiddenAt: r.isHidden ? new Date() : null })),
  );
  await tx.insert(recipeProducts).values(
    RECIPES.flatMap((r) =>
      r.products.map(([product, perGallon, unit], position) => ({ recipeId: recipeIds.get(r.name)!, position, product, perGallon, unit })),
    ),
  );
  for (const r of RESERVOIRS) {
    const reservoirId = crypto.randomUUID();
    await tx.insert(reservoirs).values({ id: reservoirId, name: r.name, capacityGallons: r.gallons, createdAt: sql`clock_timestamp()` });
    await tx.insert(tableReservoirs).values(
      r.feeds.map(({ room, table, ago }) => ({
        tableId: allTables.find((t) => t.roomId === roomIds.get(room) && t.name === table)!.id,
        reservoirId,
        fromDay: dayAgo(clock, ago),
        userId: DEFAULT_USER_ID,
      })),
    );
    if (r.readings.length === 0) continue;
    const water = r.readings.map((w) => ({ ...w, id: crypto.randomUUID() }));
    await tx.insert(readings).values(
      water.map(({ id, ago, ec, ph, tempF }) => ({
        id,
        reservoirId,
        kind: "spot" as const,
        takenAt: new Date(`${dayAgo(clock, ago)}T18:00:00Z`),
        ec,
        ph,
        waterTempC: fToC(tempF),
        userId: DEFAULT_USER_ID,
      })),
    );
    await tx.insert(reservoirFills).values(
      water.flatMap(({ id, ago, fill }) =>
        fill
          ? [
              {
                id: crypto.randomUUID(),
                reservoirId,
                filledAt: new Date(`${dayAgo(clock, ago)}T18:00:00Z`),
                kind: fill.kind,
                gallons: fill.gallons,
                recipeId: fill.recipe ? recipeIds.get(fill.recipe)! : null,
                readingId: id,
                userId: DEFAULT_USER_ID,
              },
            ]
          : [],
      ),
    );
  }
}

async function saveTargets(tx: Transaction, roomIds: Map<string, string>) {
  await tx.insert(roomTargets).values(
    TARGETS.map(({ room, ago, tempF, humidity, vpd, dewPointF, nightTempF }) => ({
      id: crypto.randomUUID(),
      roomId: roomIds.get(room)!,
      userId: DEFAULT_USER_ID,
      fromDay: dayAgo(clock, ago),
      tempLowC: fToC(tempF[0]),
      tempHighC: fToC(tempF[1]),
      humidityLow: humidity[0],
      humidityHigh: humidity[1],
      vpdLow: vpd?.[0],
      vpdHigh: vpd?.[1],
      dewPointLowC: dewPointF && fToC(dewPointF[0]),
      dewPointHighC: dewPointF && fToC(dewPointF[1]),
      nightTempLowC: nightTempF && fToC(nightTempF[0]),
      nightTempHighC: nightTempF && fToC(nightTempF[1]),
    })),
  );
}

console.log(`Endpoint: ${target.endpoint} (the dev branch). Time zone ${timeZone}, today ${clock.today}.`);
try {
  await db.transaction(async (tx) => {
    // Locks the default user, so a seed started at the same time waits, then refuses.
    const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.id, DEFAULT_USER_ID)).for("update");
    if (!user) throw new Stop("The app's default user is missing. Run npm run db:reset first.");
    const problems = notEmptyProblems(await countTables(tx));
    if (problems.length > 0) {
      throw new Stop(
        `The seed only goes into an empty database. Run npm run db:reset first.\n${problems.map((p) => `  - ${p}`).join("\n")}`,
      );
    }

    console.log("Saving, all in one transaction...");
    const { roomIds, zoneIds } = await saveRooms(tx);
    const phenoIds = new Map<string, Map<number, string>>();
    for (const { phenos, ...fields } of STRAINS) {
      phenoIds.set(fields.name, await insertStrain(tx, { id: crypto.randomUUID(), ...fields }, phenos));
    }
    await tx.insert(phenoDecisions).values(
      DECIDED.map(({ strain, pheno, ago, decision, reason, notes }) => ({
        id: crypto.randomUUID(),
        phenoId: phenoIds.get(strain)!.get(pheno)!,
        decision,
        // Its last decision before this one.
        wasKeeper: DECIDED.filter((d) => d.strain === strain && d.pheno === pheno && d.ago > ago).at(-1)?.decision === "keeper",
        reason,
        notes,
        userId: DEFAULT_USER_ID,
        createdAt: new Date(`${dayAgo(clock, ago)}T12:00:00Z`),
      })),
    );
    await saveBatches(tx, plan.originals, phenoIds, zoneIds);
    await saveBatches(tx, plan.parts, phenoIds, zoneIds);
    await saveTags(tx, [...plan.originals, ...plan.parts]);
    await savePlants(tx, plan.originals);
    await saveReadings(tx, roomIds);
    await saveTargets(tx, roomIds);
    await saveReservoirs(tx, roomIds);
    await tx.insert(roomLights).values(
      LIGHTS.map(({ room, ago, hoursOn, onAt }) => ({
        id: crypto.randomUUID(),
        roomId: roomIds.get(room)!,
        userId: DEFAULT_USER_ID,
        fromDay: dayAgo(clock, ago),
        onAt,
        hoursOn,
      })),
    );
    const at = (ago: number) => new Date(`${dayAgo(clock, ago)}T12:00:00Z`);
    const oldest = at(PAST_RUN.sinceAgo);
    const scheduleId = crypto.randomUUID();
    await tx.insert(schedules).values({ id: scheduleId, name: SCHEDULE.name });
    const tasks = SCHEDULE.tasks.map((t) => ({ ...t, id: crypto.randomUUID(), scheduleId, countsSince: oldest, createdAt: oldest }));
    await tx.insert(scheduleTasks).values(tasks);
    const taskId = (name: string) => tasks.find((t) => t.name === name)!.id;
    const { renamed } = PAST_RUN;
    const [{ countsFrom, day, untilDay, everyDays, checkIn }] = tasks.filter((t) => t.name === renamed.task);
    await tx.insert(scheduleTaskVersions).values({
      scheduleTaskId: taskId(renamed.task), name: renamed.was, countsFrom, day, untilDay, everyDays, checkIn, usedUntil: at(renamed.ago),
    });
    for (const { run, plan: grown } of [{ run: RUN, plan: SCHEDULE }, { run: PAST_RUN, plan: PAST_RUN }]) {
      const runId = crypto.randomUUID();
      const since = at(grown.sinceAgo);
      await tx.insert(runs).values({ id: runId, name: run.name, scheduleId, scheduleSince: since });
      await tx.update(batches).set({ runId, joinedRunAt: since }).where(inArray(batches.label, [...run.batches]));
      const { task, batch, ago } = grown.ticked;
      await tx.insert(events).values({
        id: crypto.randomUUID(),
        type: "task",
        occurredAt: at(ago),
        batchId: [...plan.originals, ...plan.parts].find((b) => b.label === batch)!.id,
        userId: DEFAULT_USER_ID,
        scheduleTaskId: taskId(task),
        taskName: task,
        taskSkipped: false,
        detail: tasks.find((t) => t.name === task)!.training,
      });
      const { from, to, missed, skipped } = grown.checked;
      const isIn = (days: readonly number[], n: number) => days.includes(n);
      await tx.insert(taskChecks).values(
        Array.from({ length: from - to + 1 }, (_, i) => from - i)
          .filter((n) => !isIn(missed, n))
          .map((n) => ({
            id: crypto.randomUUID(),
            runId,
            scheduleTaskId: taskId(renamed.task),
            taskName: n > renamed.ago ? renamed.was : renamed.task,
            day: dayAgo(clock, n),
            isSkipped: isIn(skipped, n),
            userId: DEFAULT_USER_ID,
            checkedAt: at(n),
          })),
      );
    }

    const huntId = crypto.randomUUID();
    await tx.insert(hunts).values({ id: huntId, name: SAMPLE_HUNT.name });
    await tx.insert(huntBatches).values(
      [...plan.originals, ...plan.parts]
        .filter((b) => SAMPLE_HUNT.batches.includes(b.label))
        .map((b) => ({ huntId, batchId: b.id, isControl: SAMPLE_HUNT.controls.includes(b.label) })),
    );

    // Everything that's in Veg room now, watered together by hand (T117).
    const vegZones = new Set([...zoneIds].flatMap(([name, id]) => (name.startsWith("Veg room ") ? [id] : [])));
    const inVeg = activeEvents(await tx.select().from(events).orderBy(asc(events.occurredAt), asc(events.createdAt)));
    const watered = [...plan.originals, ...plan.parts].filter((b) => {
      const own = inVeg.filter((e) => e.batchId === b.id);
      const isDone = own.some((e) => e.type === "archived" || e.type === "split");
      // Like the app: not one with no plants left, or from a split that was undone.
      const hasPlants = b.plants > own.reduce((sum, e) => sum + (e.lossCount ?? 0), 0);
      const isUndone = b.splitEventId !== null && !inVeg.some((e) => e.id === b.splitEventId);
      const last = own.at(-1)!.occurredAt;
      return !isDone && hasPlants && !isUndone && last < at(WATERING.ago) && vegZones.has(own.findLast((e) => e.type === "moved")?.zoneId ?? "");
    });
    const wateringId = crypto.randomUUID();
    const [recipe] = await tx.select({ id: recipes.id }).from(recipes).where(eq(recipes.name, WATERING.recipe));
    const { amount, unit, measuredAs, ec, ph, runoffEc, runoffPh } = WATERING;
    await tx.insert(waterings).values({
      id: wateringId, amount, unit, measuredAs, ec, ph, runoffEc, runoffPh, recipeId: recipe.id, userId: DEFAULT_USER_ID,
    });
    const wateredEvents = watered.map((b) => ({ id: crypto.randomUUID(), type: "watered" as const, occurredAt: at(WATERING.ago), batchId: b.id, userId: DEFAULT_USER_ID, wateringId }));
    await tx.insert(events).values(wateredEvents);

    const recipeOf = new Map((await tx.select().from(recipes)).map((r) => [r.name, r.id]));
    for (const { on, steps, ...program } of PROGRAMS) {
      const programId = crypto.randomUUID();
      await tx.insert(programs).values({ id: programId, ...program });
      const stepRows = steps.map((s, position) => ({
        id: crypto.randomUUID(), programId, position, days: s.days, name: s.name, recipeId: s.recipe && recipeOf.get(s.recipe),
      }));
      await tx.insert(programSteps).values(stepRows);
      if (!on) continue;
      const tableId = (await tx.select().from(tables)).find((t) => t.roomId === roomIds.get(on.room) && t.name === on.table)!.id;
      const tableProgramId = crypto.randomUUID();
      await tx.insert(tablePrograms).values({
        id: tableProgramId, tableId, programId, startsOn: dayAgo(clock, on.startsAgo), amount, unit, measuredAs, userId: DEFAULT_USER_ID,
      });
      const there = new Set((await tx.select().from(zones).where(eq(zones.tableId, tableId))).map((z) => z.id));
      const zoneOf = (id: string) => inVeg.findLast((e) => e.batchId === id && e.type === "moved")?.zoneId ?? "";
      await tx.insert(programChecks).values({
        id: crypto.randomUUID(), tableProgramId, turn: 1, programStepId: stepRows[0].id, stepName: steps[0].recipe!, day: dayAgo(clock, on.startsAgo),
        eventIds: wateredEvents.filter((e) => there.has(zoneOf(e.batchId))).map((e) => e.id), userId: DEFAULT_USER_ID, checkedAt: at(on.startsAgo),
      });
    }

    // One late, one ticked, so the Today page shows a chore (T239).
    const pen = crypto.randomUUID();
    await tx.insert(chores).values([
      { id: crypto.randomUUID(), roomId: roomIds.get("Clone room")!, name: "Water the mothers", everyDays: 3, firstDay: dayAgo(clock, 1), userId: DEFAULT_USER_ID },
      { id: pen, roomId: roomIds.get("Veg room")!, name: "Calibrate pH pen", everyDays: 14, firstDay: dayAgo(clock, 20), userId: DEFAULT_USER_ID },
    ]);
    await tx.insert(choreChecks).values({ id: crypto.randomUUID(), choreId: pen, choreName: "Calibrate pH pen", day: dayAgo(clock, 5), userId: DEFAULT_USER_ID });

    const savedBatches = await tx.select().from(batches);
    const savedEvents = await tx.select().from(events).orderBy(asc(events.occurredAt), asc(events.createdAt));
    const zoneNames = new Map([...zoneIds].map(([name, id]) => [id, name]));
    const wrong = seedProblems(plan, { batches: savedBatches, events: savedEvents, zoneNames }, clock);
    if (wrong.length > 0) {
      throw new Stop(`These batches didn't come out as expected:\n${wrong.map((p) => `  - ${p}`).join("\n")}`);
    }
    // Every date was counted back from today, so the day numbers would be one off after midnight.
    if (dayIn(timeZone, new Date()) !== clock.today) {
      throw new Stop("It's a new day since the seed started. Run it again.");
    }
    if (options.failBeforeCommit) throw new Stop("Failed on purpose before saving (--fail-before-commit).");

    const counts = await countTables(tx);
    for (const [name, n] of counts) if (name.startsWith("public.")) console.log(`  ${name.slice(7)}: ${n}`);
  });
} catch (err) {
  await pool.end();
  const message = err instanceof Stop ? err.message : `The database refused it: ${databaseReason(err)}`;
  stop(`\n${message}\n\nNothing was saved.`);
}
await pool.end();
console.log("\nDone. Every batch has the stage, day number, zone and plants it should. Start the app with npm run dev.");

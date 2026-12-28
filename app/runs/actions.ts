"use server";

import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { isPutAway, batchStatus } from "@/app/batches/batch-status";
import { batchNames, readActiveEvents, type Transaction } from "@/app/batches/saved-events";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { batches, batchPastRuns, DEFAULT_USER_ID, events, runPastSchedules, runs, schedules, taskChecks } from "@/db/schema";
import { runEditText, runNameError } from "./run-checks";

// Runs (T15): their name, and which batches are in them. The flip is flipBatches in
// app/batches/actions.ts, with the other saves that log events. Always lock the run before its batches.

export type RunState = { error?: string; id?: string; ok?: boolean };
export type RunBatchesState = { error?: string; changed?: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GONE = "That run doesn't exist any more. Nothing was saved.";

/** Adds an empty run. */
export async function createRun(formData: FormData): Promise<RunState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const name = String(formData.get("name") ?? "").trim();
  const nameError = runNameError(name);
  if (nameError) return { error: nameError };

  const id = crypto.randomUUID();
  try {
    await db.insert(runs).values({ id, name });
  } catch (err) {
    if (isUniqueViolation(err, "runs_name_unique")) return { error: `A run named "${name}" already exists.` };
    console.error("createRun failed", err);
    return { error: "Couldn't add the run. Nothing was saved. Please try again." };
  }
  refresh();
  return { ok: true, id };
}

/** Gives a run another name. Refused if it was renamed since the form opened (`opened`). */
export async function renameRun(formData: FormData): Promise<RunState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const runId = String(formData.get("runId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const opened = String(formData.get("opened") ?? "");
  const nameError = runNameError(name);
  if (!UUID.test(runId)) return { error: GONE };
  if (nameError) return { error: nameError };

  let result: RunState;
  try {
    result = await db.transaction(async (tx): Promise<RunState> => {
      const run = await lockRun(tx, runId);
      if (!run) return { error: GONE };
      if (run.name !== opened) {
        return { error: `This run was renamed to "${run.name}" since you opened this form. Nothing was saved.` };
      }
      await tx.update(runs).set({ name }).where(eq(runs.id, runId));
      return { ok: true };
    });
  } catch (err) {
    if (isUniqueViolation(err, "runs_name_unique")) return { error: `A run named "${name}" already exists.` };
    console.error("renameRun failed", err);
    return { error: "Couldn't rename the run. Nothing was saved. Please try again." };
  }
  refresh();
  return result;
}

/**
 * Puts a schedule on a run, changes it, or takes it off (an empty `scheduleId`). Tasks from before
 * now are never overdue. Refused if the run's schedule changed since the form opened (`opened`).
 */
export async function setRunSchedule(formData: FormData): Promise<RunState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const runId = String(formData.get("runId") ?? "");
  const scheduleId = String(formData.get("scheduleId") ?? "").toLowerCase();
  const opened = String(formData.get("opened") ?? "");
  if (!UUID.test(runId)) return { error: GONE };
  if (scheduleId && !UUID.test(scheduleId)) return { error: "Pick a schedule." };

  let result: RunState;
  try {
    result = await db.transaction(async (tx): Promise<RunState> => {
      // The schedule first, then the run, like every save on both.
      if (scheduleId) {
        const [schedule] = await tx.select().from(schedules).where(eq(schedules.id, scheduleId)).for("share");
        if (!schedule || schedule.removedAt) return { error: "That schedule was removed. Nothing was saved." };
      }
      const run = await lockRun(tx, runId);
      if (!run) return { error: GONE };
      if ((run.scheduleId ?? "") !== opened) {
        return { error: "This run's schedule was changed since you opened this form. Nothing was saved." };
      }
      if (scheduleId !== opened) {
        // The one it had stays known, for looking back at how the run was grown (T244).
        if (run.scheduleId && run.scheduleSince) {
          await tx.insert(runPastSchedules).values({
            id: crypto.randomUUID(), runId, scheduleId: run.scheduleId, since: run.scheduleSince, until: new Date(),
          });
        }
        await tx
          .update(runs)
          .set({ scheduleId: scheduleId || null, scheduleSince: scheduleId ? new Date() : null })
          .where(eq(runs.id, runId));
      }
      return { ok: true };
    });
  } catch (err) {
    console.error("setRunSchedule failed", err);
    return { error: "Couldn't save the schedule. Nothing was changed. Please try again." };
  }
  refresh();
  return result;
}

/** Removes a run with no batches left in it, e.g. one added by mistake. */
export async function removeRun(runId: string): Promise<RunState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!UUID.test(String(runId))) return { error: GONE };

  let result: RunState;
  try {
    result = await db.transaction(async (tx): Promise<RunState> => {
      const run = await lockRun(tx, runId);
      if (!run) return { error: GONE };
      const [check] = await tx
        .select({ id: taskChecks.id })
        .from(taskChecks)
        .where(eq(taskChecks.runId, runId))
        .limit(1);
      if (check) return { error: "This run has daily tasks ticked on it, so it stays. Nothing was removed." };
      const rows = await tx
        .select({ id: batches.id, splitEventId: batches.splitEventId })
        .from(batches)
        .where(eq(batches.runId, runId))
        .orderBy(asc(batches.id))
        .for("update");
      // What the run's page doesn't list, so can't be taken out there: split originals, and batches
      // from an undone split. They don't keep a run that looks empty.
      const own = rows.length > 0 ? await readActiveEvents(tx, ...rows.map((b) => b.id)) : [];
      const splitIds = new Set(own.filter((e) => e.type === "split").map((e) => e.batchId));
      const left = await countingBatches(tx, rows.filter((b) => !splitIds.has(b.id)));
      if (left.length > 0) {
        return { error: "This run still has batches in it. Take them out first. Nothing was removed." };
      }
      if (rows.length > 0) {
        await setRun(tx, rows.map((b) => b.id), null, runEditText({ from: run.name }));
      }
      // Nothing was ticked on the run itself, so its past schedules and batches say nothing.
      await tx.delete(runPastSchedules).where(eq(runPastSchedules.runId, runId));
      await tx.delete(batchPastRuns).where(eq(batchPastRuns.runId, runId));
      await tx.delete(runs).where(eq(runs.id, runId));
      return { ok: true };
    });
  } catch (err) {
    console.error("removeRun failed", err);
    return { error: "Couldn't remove the run. Nothing was removed. Please try again." };
  }
  refresh();
  return result;
}

/** Puts the ticked batches in a run, all or nothing. One that's in another run is refused. */
export async function addToRun(formData: FormData): Promise<RunBatchesState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  return changeRun(formData, "add");
}

/** Takes the ticked batches out of a run, all or nothing. Archived ones too. */
export async function takeOutOfRun(formData: FormData): Promise<RunBatchesState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  return changeRun(formData, "takeOut");
}

async function changeRun(formData: FormData, change: "add" | "takeOut"): Promise<RunBatchesState> {
  // TODO: check the logged-in user once logins exist.
  const runId = String(formData.get("runId") ?? "").toLowerCase();
  const batchIds = [...new Set(formData.getAll("batchId").map((id) => String(id).toLowerCase()))].sort();
  if (!UUID.test(runId)) return { error: GONE };
  if (batchIds.length === 0) return { error: "Tick at least one batch." };
  if (!batchIds.every((id) => UUID.test(id))) return { error: "Unknown batch." };

  let result: RunBatchesState;
  try {
    result = await db.transaction(async (tx): Promise<RunBatchesState> => {
      const run = await lockRun(tx, runId);
      if (!run) return { error: GONE };
      const rows = await tx
        .select({
          id: batches.id,
          runId: batches.runId,
          splitEventId: batches.splitEventId,
          startingPlantCount: batches.startingPlantCount,
        })
        .from(batches)
        .where(inArray(batches.id, batchIds))
        .orderBy(asc(batches.id))
        .for("update");
      if (rows.length !== batchIds.length) return { error: "One of the batches doesn't exist. Nothing was saved." };
      const names = await batchNames(tx, batchIds);
      const refuse = (id: string, why: string) => ({ error: `Nothing was saved. ${names.get(id)}: ${why}` });

      const counting = new Set((await countingBatches(tx, rows)).map((b) => b.id));
      const own = await readActiveEvents(tx, ...batchIds);
      const changed: string[] = [];
      for (const b of rows) {
        const events = own.filter((e) => e.batchId === b.id);
        if (!counting.has(b.id)) return refuse(b.id, "the split that made it was undone.");
        if (events.some((e) => e.type === "split")) return refuse(b.id, "it was split. Pick the batches it was split into.");
        // Done already, by a second tap or on another phone, so it isn't logged twice.
        if ((change === "add") === (b.runId === runId)) continue;
        if (change === "add") {
          if (b.runId) return refuse(b.id, "it's in another run now. Take it out there first.");
          // Its own last stage event decides this, also on a batch made by a split.
          const { stage } = batchStatus(b.startingPlantCount, events);
          if (stage === "Archived") return refuse(b.id, "it's archived now.");
          if (isPutAway(stage)) return refuse(b.id, "it's harvested and put away already.");
        }
        changed.push(b.id);
      }
      if (changed.length === 0) return { changed: 0 };
      await setRun(
        tx,
        changed,
        change === "add" ? runId : null,
        runEditText(change === "add" ? { to: run.name } : { from: run.name }),
      );
      return { changed: changed.length };
    });
  } catch (err) {
    // Returned instead of thrown so the ticks stay.
    console.error("changeRun failed", err);
    return { error: "Couldn't save. Nothing was changed. Please try again." };
  }
  // Also after a refusal, since the page was out of date.
  refresh();
  return result;
}

/** Doesn't block a split, which points its new batches at the run (FOR KEY SHARE). */
async function lockRun(tx: Transaction, runId: string) {
  const [run] = await tx.select().from(runs).where(eq(runs.id, runId)).for("no key update");
  return run;
}

/** Leaves out the batches whose split was undone. */
async function countingBatches<T extends { splitEventId: string | null }>(tx: Transaction, rows: T[]): Promise<T[]> {
  const splitIds = rows.flatMap((b) => b.splitEventId ?? []);
  if (splitIds.length === 0) return rows;
  const voids = await tx
    .select({ id: events.voidsEventId })
    .from(events)
    .where(inArray(events.voidsEventId, splitIds));
  const undone = new Set(voids.map((v) => v.id));
  return rows.filter((b) => !b.splitEventId || !undone.has(b.splitEventId));
}

/** Changes the batches' run and says so on each one's timeline, like any other edit. */
async function setRun(tx: Transaction, batchIds: string[], runId: string | null, text: string) {
  // The run they were in until now keeps them, for what it asked for back then.
  const from = await tx.select().from(batches).where(and(inArray(batches.id, batchIds), isNotNull(batches.runId)));
  if (from.length > 0) {
    await tx.insert(batchPastRuns).values(from.map((b) => ({ batchId: b.id, runId: b.runId!, joinedAt: b.joinedRunAt!, leftAt: new Date() })));
  }
  await tx
    .update(batches)
    .set({ runId, joinedRunAt: runId ? new Date() : null })
    .where(inArray(batches.id, batchIds));
  await tx.insert(events).values(
    batchIds.map((batchId) => ({
      id: crypto.randomUUID(),
      type: "edited" as const,
      occurredAt: new Date(),
      batchId,
      userId: DEFAULT_USER_ID,
      notes: text,
      // The real clock, not now(), which is from before any wait for the locks above.
      createdAt: sql`clock_timestamp()`,
    })),
  );
}

"use server";

import { isOk, once } from "@/app/batches/save-once";
import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import type { Transaction } from "@/app/batches/saved-events";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { runs, schedules, scheduleTasks, scheduleTaskVersions } from "@/db/schema";
import { daysChanged, readTask, scheduleNameError, taskValues } from "./task-checks";

// Schedules and their tasks (T17). Every save locks the schedule first, before any run or batch, so
// a tick (tickTask) never sees one halfway changed.

export type ScheduleState = { error?: string; ok?: boolean; id?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GONE = "That schedule was removed. Nothing was saved.";
const TASK_CHANGED = "This task was changed or removed since you opened this form. Nothing was saved.";
const taken = (name: string) => `A schedule named "${name}" already exists.`;

async function lockSchedule(tx: Transaction, id: string) {
  const [schedule] = await tx.select().from(schedules).where(eq(schedules.id, id)).for("update");
  return schedule && !schedule.removedAt ? schedule : undefined;
}

/** Adds a schedule, empty or with the tasks of another one (`copyId`). */
export async function createSchedule(formData: FormData): Promise<ScheduleState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const name = String(formData.get("name") ?? "").trim();
  const copyId = String(formData.get("copyId") ?? "");
  const nameError = scheduleNameError(name);
  if (nameError) return { error: nameError };
  if (copyId && !UUID.test(copyId)) return { error: "Pick a schedule to copy." };

  const id = crypto.randomUUID();
  let result: ScheduleState;
  try {
    result = await db.transaction(async (tx): Promise<ScheduleState> => {
      if (copyId && !(await lockSchedule(tx, copyId))) return { error: GONE };
      await tx.insert(schedules).values({ id, name });
      if (copyId) {
        const tasks = await tx
          .select()
          .from(scheduleTasks)
          .where(and(eq(scheduleTasks.scheduleId, copyId), isNull(scheduleTasks.removedAt)));
        if (tasks.length > 0) {
          await tx.insert(scheduleTasks).values(
            tasks.map(({ name, countsFrom, day, untilDay, everyDays, checkIn, training, onBatches }) => ({
              id: crypto.randomUUID(), scheduleId: id, name, countsFrom, day, untilDay, everyDays, checkIn, training, onBatches,
            })),
          );
        }
      }
      return { ok: true, id };
    });
  } catch (err) {
    if (isUniqueViolation(err, "schedules_name_unique")) return { error: taken(name) };
    console.error("createSchedule failed", err);
    return { error: "Couldn't add the schedule. Nothing was saved. Please try again." };
  }
  refresh();
  return result;
}

/** Gives a schedule another name. Refused if it was renamed since the form opened (`opened`). */
export async function renameSchedule(formData: FormData): Promise<ScheduleState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const id = String(formData.get("scheduleId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const nameError = scheduleNameError(name);
  if (!UUID.test(id)) return { error: GONE };
  if (nameError) return { error: nameError };
  let result: ScheduleState;
  try {
    result = await db.transaction(async (tx): Promise<ScheduleState> => {
      const schedule = await lockSchedule(tx, id);
      if (!schedule) return { error: GONE };
      if (schedule.name !== String(formData.get("opened") ?? "")) {
        return { error: `It was renamed to "${schedule.name}" since you opened this form. Nothing was saved.` };
      }
      await tx.update(schedules).set({ name }).where(eq(schedules.id, id));
      return { ok: true };
    });
  } catch (err) {
    if (isUniqueViolation(err, "schedules_name_unique")) return { error: taken(name) };
    console.error("renameSchedule failed", err);
    return { error: "Couldn't rename the schedule. Nothing was saved. Please try again." };
  }
  refresh();
  return result;
}

/** Hides a schedule no run uses. Past ticks of its tasks stay on their batches. */
export async function removeSchedule(scheduleId: string): Promise<ScheduleState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!UUID.test(String(scheduleId))) return { error: GONE };
  let result: ScheduleState;
  try {
    result = await db.transaction(async (tx): Promise<ScheduleState> => {
      if (!(await lockSchedule(tx, scheduleId))) return { error: GONE };
      const [run] = await tx.select({ name: runs.name }).from(runs).where(eq(runs.scheduleId, scheduleId)).limit(1);
      if (run) return { error: `The run "${run.name}" uses it. Take it off that run first. Nothing was removed.` };
      await tx.update(schedules).set({ removedAt: new Date() }).where(eq(schedules.id, scheduleId));
      return { ok: true };
    });
  } catch (err) {
    console.error("removeSchedule failed", err);
    return { error: "Couldn't remove the schedule. Nothing was removed. Please try again." };
  }
  refresh();
  return result;
}

/**
 * Adds a task, or changes one (`taskId`, with `opened`: the task as the form showed it). It changes on
 * every run that uses the schedule. New days only count from now, so nothing is late right away.
 */
export async function saveTask(formData: FormData): Promise<ScheduleState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const scheduleId = String(formData.get("scheduleId") ?? "");
  const taskId = String(formData.get("taskId") ?? "");
  if (!UUID.test(scheduleId)) return { error: GONE };
  if (taskId && !UUID.test(taskId)) return { error: TASK_CHANGED };
  const read = readTask((name) => String(formData.get(name) ?? ""));
  if (read.error !== undefined) return { error: read.error };
  const { task } = read;

  let result: ScheduleState;
  try {
    result = await db.transaction((tx) => once(tx, formData, isOk, async (): Promise<ScheduleState> => {
      if (!(await lockSchedule(tx, scheduleId))) return { error: GONE };
      if (!taskId) {
        await tx.insert(scheduleTasks).values({ id: crypto.randomUUID(), scheduleId, ...task, countsSince: new Date() });
        return { ok: true };
      }
      const old = await readOpenTask(tx, scheduleId, taskId);
      if (!old || taskValues(old) !== String(formData.get("opened") ?? "")) return { error: TASK_CHANGED };
      // One is ticked on each batch, the other on the run, so past ticks wouldn't fit any more.
      if ((old.everyDays === null) !== (task.everyDays === null)) {
        return { error: "A one-time task can't become a repeating one, or the other way round. Remove it and add a new one." };
      }
      if (taskValues(old) === taskValues(task)) return { ok: true };
      // What it said until now stays, for looking back at a run that used it (T244).
      const { name, countsFrom, day, untilDay, everyDays, checkIn, training } = old;
      await tx.insert(scheduleTaskVersions).values({
        id: crypto.randomUUID(), scheduleTaskId: taskId, name, countsFrom, day, untilDay, everyDays, checkIn, training, usedUntil: new Date(),
      });
      await tx
        .update(scheduleTasks)
        .set({ ...task, ...(daysChanged(old, task) ? { countsSince: new Date() } : {}) })
        .where(eq(scheduleTasks.id, taskId));
      return { ok: true };
    }));
  } catch (err) {
    console.error("saveTask failed", err);
    return { error: "Couldn't save the task. Nothing was saved. Please try again." };
  }
  refresh();
  return result;
}

/** Takes a task off its schedule by hiding it. Past ticks stay on their batches. */
export async function removeTask(scheduleId: string, taskId: string): Promise<ScheduleState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!UUID.test(String(scheduleId)) || !UUID.test(String(taskId))) return { error: TASK_CHANGED };
  let result: ScheduleState;
  try {
    result = await db.transaction(async (tx): Promise<ScheduleState> => {
      if (!(await lockSchedule(tx, scheduleId))) return { error: GONE };
      if (!(await readOpenTask(tx, scheduleId, taskId))) return { error: "That task was removed already." };
      await tx.update(scheduleTasks).set({ removedAt: new Date() }).where(eq(scheduleTasks.id, taskId));
      return { ok: true };
    });
  } catch (err) {
    console.error("removeTask failed", err);
    return { error: "Couldn't remove the task. Nothing was removed. Please try again." };
  }
  refresh();
  return result;
}

async function readOpenTask(tx: Transaction, scheduleId: string, taskId: string) {
  const [task] = await tx
    .select()
    .from(scheduleTasks)
    .where(
      and(eq(scheduleTasks.id, taskId), eq(scheduleTasks.scheduleId, scheduleId), isNull(scheduleTasks.removedAt)),
    );
  return task;
}

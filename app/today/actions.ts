"use server";

import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { and, asc, eq, gte, inArray, isNull } from "drizzle-orm";
import { pickedTime } from "@/app/batches/event-time";
import { db } from "@/db";
import { DEFAULT_USER_ID, runs, schedules, scheduleTasks, scheduleTaskVersions, taskChecks } from "@/db/schema";

// Repeating tasks (T18): one check per run and turn. One-time tasks are events on each batch, so
// they're saved with tickTask in app/batches/actions.ts.

export type CheckState = {
  error?: string;
  ok?: boolean;
  /** Nothing was saved: this turn was ticked already, maybe on another phone. */
  wasTicked?: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Checks one turn of a repeating task, done or skipped. `id` comes from the device, so it saves once. */
export async function checkTurn(formData: FormData): Promise<CheckState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const id = String(formData.get("id") ?? "");
  const runId = String(formData.get("runId") ?? "");
  const taskId = String(formData.get("taskId") ?? "");
  const day = String(formData.get("day") ?? "");
  const { occurredAt, error: dayError } = pickedTime(day, String(formData.get("timeZone") ?? ""));
  if (![id, runId, taskId].every((v) => UUID.test(v))) return { error: "Reload the page and try again." };
  if (dayError !== undefined) return { error: dayError };

  let result: CheckState;
  try {
    result = await db.transaction(async (tx): Promise<CheckState> => {
      const [schedule] = await tx
        .select({ id: schedules.id })
        .from(schedules)
        .innerJoin(scheduleTasks, eq(scheduleTasks.scheduleId, schedules.id))
        .where(eq(scheduleTasks.id, taskId))
        .for("share", { of: schedules });
      const [run] = await tx.select().from(runs).where(eq(runs.id, runId)).for("no key update");
      const [task] = await tx.select().from(scheduleTasks).where(eq(scheduleTasks.id, taskId));
      if (!schedule || !run || run.scheduleId !== schedule.id || !task || task.removedAt || task.everyDays === null) {
        return { error: "The schedule was changed, so nothing was saved. The page is up to date again." };
      }
      // A day that's ticked later keeps the name the task had then (T241).
      const [old] = await tx
        .select({ name: scheduleTaskVersions.name })
        .from(scheduleTaskVersions)
        .where(and(eq(scheduleTaskVersions.scheduleTaskId, taskId), gte(scheduleTaskVersions.usedUntil, occurredAt)))
        .orderBy(asc(scheduleTaskVersions.usedUntil))
        .limit(1);
      const saved = await tx
        .insert(taskChecks)
        .values({
          id,
          runId,
          scheduleTaskId: taskId,
          taskName: old?.name ?? task.name,
          day,
          isSkipped: formData.get("skipped") === "on",
          userId: DEFAULT_USER_ID,
        })
        // Checked already, on another phone or by a second tap.
        .onConflictDoNothing()
        .returning({ id: taskChecks.id });
      if (saved.length > 0) return { ok: true };
      // The same one sent twice, e.g. after a lost connection, is saved.
      const [own] = await tx.select({ id: taskChecks.id }).from(taskChecks).where(eq(taskChecks.id, id));
      return { ok: true, wasTicked: !own };
    });
  } catch (err) {
    console.error("checkTurn failed", err);
    return { error: "Couldn't save the task. Nothing was saved. Please try again." };
  }
  refresh();
  return result;
}

/** Takes checks back by hiding them. */
export async function undoChecks(ids: string[]): Promise<CheckState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!Array.isArray(ids) || ids.length === 0 || !ids.every((v) => UUID.test(String(v)))) {
    return { error: "Reload the page and try again." };
  }
  try {
    await db
      .update(taskChecks)
      .set({ removedAt: new Date(), removedBy: DEFAULT_USER_ID })
      .where(and(inArray(taskChecks.id, ids), isNull(taskChecks.removedAt)));
  } catch (err) {
    console.error("undoChecks failed", err);
    return { error: "Couldn't undo it. Nothing was changed. Please try again." };
  }
  refresh();
  return { ok: true };
}

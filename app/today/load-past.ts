import { asc, and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { batchPastRuns, runPastSchedules, runs, schedules, scheduleTasks, scheduleTaskVersions, taskChecks } from "@/db/schema";
import type { loadBatches } from "../batches/batch-data";
import { isCurrent, isObservation } from "../batches/batch-status";
import { countsInRun } from "../runs/run-summary";
import { type PastBatch, type PastRun, type PastTask, taskWindows } from "./past-tasks";

// Server-side only. What the "Past tasks" of a run and a batch are worked out from, in the browser.

type Batch = Awaited<ReturnType<typeof loadBatches>>["batches"][number];
export function pastBatch(b: Batch, joinedRunAt: Date, leftRunAt?: Date): PastBatch {
  return {
    id: b.id,
    name: `${b.strainName} #${b.phenoNumber} ${b.label}`,
    isMother: b.isMother,
    isAutoflower: b.isAutoflower,
    startingPlantCount: b.startingPlantCount,
    joinedRunAt,
    leftRunAt,
    canNote: isCurrent(b) && !b.splitInto,
    splitAt: b.splitAt,
    flowerTime: b.flowerTime,
    // Only what the days, the plants left and the ticks come from.
    history: b.history
      .filter((e) => e.type === "task" || !(e.type === "moved" || isObservation(e.type)))
      .map(({ id, type, occurredAt, isEstimated, notes, lossCount, scheduleTaskId, taskName, taskSkipped }) => ({
        id, type, occurredAt, isEstimated, notes, lossCount, scheduleTaskId, taskName, taskSkipped,
      })),
  };
}

/** A run with every task its schedules ever had, all its batches and all its checks. */
export async function loadPastRun(runId: string, batches: Batch[]): Promise<PastRun> {
  const [[run], past, stays, checks] = await Promise.all([
    db.select().from(runs).where(eq(runs.id, runId)),
    db.select().from(runPastSchedules).where(eq(runPastSchedules.runId, runId)).orderBy(asc(runPastSchedules.since)),
    db.select().from(batchPastRuns).where(eq(batchPastRuns.runId, runId)),
    db
      .select({
        id: taskChecks.id,
        taskId: taskChecks.scheduleTaskId,
        taskName: taskChecks.taskName,
        day: taskChecks.day,
        isSkipped: taskChecks.isSkipped,
        checkedAt: taskChecks.checkedAt,
      })
      .from(taskChecks)
      .where(and(eq(taskChecks.runId, runId), isNull(taskChecks.removedAt)))
      .orderBy(asc(taskChecks.day), asc(taskChecks.checkedAt)),
  ]);
  const plans: { scheduleId: string; since: Date; until?: Date }[] = [...past];
  if (run?.scheduleId && run.scheduleSince) plans.push({ scheduleId: run.scheduleId, since: run.scheduleSince });
  const scheduleIds = [...new Set(plans.map((p) => p.scheduleId))];
  const [found, versions] =
    scheduleIds.length === 0
      ? [[], []]
      : await Promise.all([
          // Removed ones too: they were asked for until then.
          db
            .select({ task: scheduleTasks, scheduleName: schedules.name })
            .from(scheduleTasks)
            .innerJoin(schedules, eq(scheduleTasks.scheduleId, schedules.id))
            .where(inArray(scheduleTasks.scheduleId, scheduleIds))
            .orderBy(asc(scheduleTasks.day), asc(scheduleTasks.createdAt)),
          db
            .select()
            .from(scheduleTaskVersions)
            .innerJoin(scheduleTasks, eq(scheduleTaskVersions.scheduleTaskId, scheduleTasks.id))
            .where(inArray(scheduleTasks.scheduleId, scheduleIds))
            .orderBy(asc(scheduleTaskVersions.usedUntil)),
        ]);
  return {
    id: runId,
    checks,
    batches: batches
      .filter(countsInRun)
      .flatMap((b) => {
        const own = stays.filter((s) => s.batchId === b.id);
        const isIn = b.runId === runId;
        if (!isIn && own.length === 0) return [];
        // Taken out and put back counts as one stay (T258).
        const joined = [...own.map((s) => s.joinedAt), ...(isIn ? [b.joinedRunAt ?? run?.createdAt ?? new Date()] : [])];
        const left = own.map((s) => s.leftAt).reduce<Date | undefined>((a, c) => (a && a > c ? a : c), undefined);
        return [pastBatch(b, joined.reduce((a, c) => (a < c ? a : c)), isIn ? undefined : left)];
      }),
    tasks: scheduleIds.flatMap((scheduleId) =>
      found
        .filter((f) => f.task.scheduleId === scheduleId)
        .flatMap(({ task, scheduleName }): PastTask[] => {
          const windows = taskWindows(
            task,
            versions.map((v) => v.schedule_task_versions).filter((v) => v.scheduleTaskId === task.id),
            plans.filter((p) => p.scheduleId === scheduleId),
          );
          if (windows.length === 0) return [];
          return [{ id: task.id, onBatches: task.onBatches, scheduleName, isOpen: run?.scheduleId === scheduleId && !task.removedAt, windows }];
        }),
    ),
  };
}

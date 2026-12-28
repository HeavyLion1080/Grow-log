import { and, eq, gte, isNull } from "drizzle-orm";
import { db } from "@/db";
import { runs, scheduleTasks, taskChecks } from "@/db/schema";
import type { loadBatches } from "../batches/batch-data";
import type { RowBatch } from "../batches/batch-checklist";
import { isPutAway, isObservation } from "../batches/batch-status";
import { countsInRun } from "../runs/run-summary";
import type { DueBatch, DueRun } from "./due-tasks";

// Server-side only. What Home and Today work out the due tasks from, in the browser.

/** Longer than a repeating task can wait (MAX_EVERY_DAYS), so every check that matters is loaded. */
const CHECK_DAYS = 70;

export type TaskBatch = DueBatch & RowBatch & { zoneId?: string };

/** Every run with a schedule, with its open tasks, growing batches and recent checks. */
export async function loadDueRuns(
  batches: Awaited<ReturnType<typeof loadBatches>>["batches"],
): Promise<DueRun<TaskBatch>[]> {
  const since = new Date(Date.now() - CHECK_DAYS * 86_400_000).toISOString().slice(0, 10);
  const [allRuns, tasks, checks] = await Promise.all([
    db.select().from(runs).orderBy(runs.createdAt),
    db.select().from(scheduleTasks).where(isNull(scheduleTasks.removedAt)).orderBy(scheduleTasks.day, scheduleTasks.createdAt),
    db
      .select({
        id: taskChecks.id,
        runId: taskChecks.runId,
        taskId: taskChecks.scheduleTaskId,
        day: taskChecks.day,
        isSkipped: taskChecks.isSkipped,
        checkedAt: taskChecks.checkedAt,
      })
      .from(taskChecks)
      .innerJoin(runs, eq(taskChecks.runId, runs.id))
      .where(and(isNull(taskChecks.removedAt), gte(taskChecks.day, since))),
  ]);

  return allRuns.flatMap((run) => {
    if (!run.scheduleId || !run.scheduleSince) return [];
    const isForDried = tasks.some((t) => t.scheduleId === run.scheduleId && t.countsFrom === "dried");
    return [
      {
        id: run.id,
        name: run.name,
        scheduleSince: run.scheduleSince,
        tasks: tasks.filter((t) => t.scheduleId === run.scheduleId),
        checks: checks.filter((c) => c.runId === run.id),
        batches: batches
          .filter((b) => b.runId === run.id && countsInRun(b) && b.stage !== "Archived" && (!isPutAway(b.stage) || (b.stage === "Dried" && isForDried)))
          .map((b) => ({
            id: b.id,
            zoneId: b.zoneId,
            label: b.label,
            strainName: b.strainName,
            phenoNumber: b.phenoNumber,
            stage: b.stage,
            stageStartedAt: b.stageStartedAt,
            isStageStartEstimated: b.isStageStartEstimated,
            isMother: b.isMother,
            isAutoflower: b.isAutoflower,
            plantCount: b.plantCount,
            flowerTime: b.flowerTime,
            joinedRunAt: b.joinedRunAt ?? run.scheduleSince!,
            // Only what the due days come from.
            history: b.history
              .filter((e) => e.type === "task" || !(e.type === "moved" || e.type === "loss" || isObservation(e.type)))
              .map(({ id, type, occurredAt, isEstimated, notes, scheduleTaskId, taskSkipped }) => ({
                id, type, occurredAt, isEstimated, notes, scheduleTaskId, taskSkipped,
              })),
          })),
      },
    ];
  });
}

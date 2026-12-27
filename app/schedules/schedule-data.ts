import { asc, isNull } from "drizzle-orm";
import { db } from "@/db";
import { runs, schedules, scheduleTasks } from "@/db/schema";

// Server-side only.

/** Every schedule that isn't removed, by name, with its tasks in day order and the runs that use it. */
export async function loadSchedules() {
  const [all, tasks, allRuns] = await Promise.all([
    db.select().from(schedules).where(isNull(schedules.removedAt)).orderBy(asc(schedules.name)),
    db
      .select()
      .from(scheduleTasks)
      .where(isNull(scheduleTasks.removedAt))
      .orderBy(asc(scheduleTasks.day), asc(scheduleTasks.createdAt)),
    db.select({ id: runs.id, name: runs.name, scheduleId: runs.scheduleId }).from(runs).orderBy(asc(runs.createdAt)),
  ]);
  return all.map((s) => ({
    ...s,
    tasks: tasks.filter((t) => t.scheduleId === s.id),
    runs: allRuns.filter((r) => r.scheduleId === s.id),
  }));
}

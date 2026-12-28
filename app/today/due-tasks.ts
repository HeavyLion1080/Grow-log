import type { CheckIn, CountsFrom } from "../../db/schedule-types";
import type { EventType } from "../../db/event-types";
import type { Stage } from "../batches/batch-status";
import { type Clock, daysBetween, isUnknownStart, stagePeriods, stageStartedAt } from "../batches/day-counter";
import { dayIn } from "../batches/event-time";
import { expectedHarvest } from "../batches/harvest-time";
import { HARVEST_DAY, mirrored, type TaskDays } from "../schedules/task-checks";
import type { FlowerTime } from "../strains/flower-time";

// What a run's schedule asks for today (T18, T19). Worked out from each batch's events, never stored.
// Used in the browser, since days follow the device's calendar.
//
// A one-time task is due per batch, since batches in a run can be flipped on different days, and is
// ticked with an event on each. A repeating one is one job for the whole run, counted from the batch
// that's furthest along, and is ticked with one check per turn.

export type DueTask = TaskDays & { id: string; name: string; checkIn: CheckIn; countsSince: Date; onBatches?: boolean };
export type DueEvent = {
  id: string;
  type: EventType;
  occurredAt: Date;
  isEstimated: boolean;
  notes: string | null;
  scheduleTaskId?: string | null;
  taskSkipped?: boolean | null;
};
export type DueBatch = {
  id: string;
  stage?: Stage;
  isMother: boolean;
  isAutoflower: boolean;
  plantCount: number;
  joinedRunAt: Date;
  /** Its pheno's or strain's, for tasks before the harvest (T240). */
  flowerTime?: FlowerTime;
  /** Every event that counts, with those from before a split. Oldest first. */
  history: DueEvent[];
};
export type DueCheck = { id: string; taskId: string; day: string; isSkipped: boolean; checkedAt: Date };
export type DueRun<B extends DueBatch> = {
  id: string;
  name: string;
  scheduleSince: Date;
  tasks: DueTask[];
  batches: B[];
  checks: DueCheck[];
};

export type DueItem<B> = {
  key: string;
  /** "batches": one event each. "run": one check for the whole run. */
  kind: "batches" | "run";
  status: "overdue" | "due" | "upcoming" | "done";
  runId: string;
  runName: string;
  taskId: string;
  name: string;
  checkIn: CheckIn;
  countsFrom: CountsFrom;
  /** "run" only: ticking it is also noted on each batch (T243). */
  onBatches: boolean;
  /** The day numbers of its batches today, lowest and highest. */
  days: [number, number];
  isEstimated: boolean;
  /** The day it was due (its last day, if it had a window), or comes due. YYYY-MM-DD. */
  date: string;
  /** Due only: its last day is still ahead, so it can wait. */
  untilDate?: string;
  daysLate: number;
  batches: B[];
  /** Done today: what to take back, and whether it was skipped, not done. */
  tickIds: string[];
  isSkipped: boolean;
};

/** How many days ahead Today looks. */
export const DAYS_AHEAD = 7;

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}

export const STAGE_OF = { veg: "Veg", flower: "Flower", clone: "Clone", drying: "Drying", dried: "Dried" } as const;

/** Day 1 of a harvest task's mirrored days, so the expected harvest is day HARVEST_DAY. */
export const harvestDayOne = (harvestDay: string) => addDays(harvestDay, 1 - HARVEST_DAY);

/**
 * Where a batch's day 1 is for this kind of task, or undefined if the task isn't for it now: it's in
 * another stage, has no plants left, or its date isn't known. A mother stays in veg, so she gets no
 * veg tasks. `ticksFrom`: ticks from before that belong to an earlier flower or veg (a reveg).
 */
export function countStart(
  from: CountsFrom,
  b: Pick<DueBatch, "stage" | "isMother" | "isAutoflower" | "plantCount" | "history" | "flowerTime">,
  timeZone: string,
): { startedAt: Date; isEstimated: boolean; ticksFrom?: Date } | undefined {
  if (b.plantCount === 0) return undefined;
  if (from === "sown") {
    // An autoflower's age also counts as a seedling, which ageStart leaves out.
    if (!b.isAutoflower || (b.stage !== "Seedling" && b.stage !== "Veg" && b.stage !== "Flower")) return undefined;
    const sown = b.history.find((e) => e.type === "sown");
    return sown && !isUnknownStart(sown) ? { startedAt: sown.occurredAt, isEstimated: sown.isEstimated } : undefined;
  }
  if (from === "harvest") {
    const sown = b.history.find((e) => e.type === "sown");
    const flower = countStart("flower", b, timeZone);
    const ready = expectedHarvest(
      { ...b, stageStartedAt: flower?.startedAt, isStageStartEstimated: flower?.isEstimated ?? false, sown: sown && !isUnknownStart(sown) ? sown : undefined },
      timeZone,
    );
    // Noon UTC, like any day that was picked.
    return ready && { startedAt: new Date(`${harvestDayOne(ready.from)}T12:00:00Z`), isEstimated: ready.isEstimated, ticksFrom: flower?.ticksFrom };
  }
  const stage = STAGE_OF[from];
  if (b.stage !== stage || (from === "veg" && b.isMother)) return undefined;
  const startedAt = stageStartedAt(b.history);
  if (!startedAt) return undefined;
  const periods = stagePeriods(b.history);
  return {
    startedAt,
    isEstimated: periods.at(-1)?.isEstimated ?? false,
    ticksFrom: periods.slice(0, -1).findLast((p) => p.stage === stage)?.endedAt,
  };
}

/**
 * Is it a repeating task's turn on this day? `dayOnes` are the day 1 of each batch it counts for then.
 * The one that's furthest along sets the days, so the run has one rhythm.
 */
export function isTurnOn({ day, untilDay, everyDays }: TaskDays, dayOnes: string[], date: string): boolean {
  if (everyDays === null || dayOnes.length === 0) return false;
  const dayOn = (dayOne: string) => daysBetween(dayOne, date) + 1;
  const n = Math.max(...dayOnes.map(dayOn)) - day;
  return n >= 0 && n % everyDays === 0 && dayOnes.some((d) => dayOn(d) >= day && dayOn(d) <= (untilDay ?? day));
}

/** The batch's tick for a one-time task, if it has one in the stage it's in now. */
export function tickOf<E extends DueEvent>(taskId: string, history: E[], ticksFrom?: Date): E | undefined {
  return history.findLast(
    (e) => e.type === "task" && e.scheduleTaskId === taskId && (!ticksFrom || e.occurredAt >= ticksFrom),
  );
}

/**
 * A check from up to half a round before a turn was for that turn too (T259): the days shift when the
 * batch furthest along is harvested, and the same job isn't asked twice. Later in the round it is asked,
 * or a spray would wait almost two rounds.
 */
export const isCheckFor = (checkDay: string, turn: string, everyDays: number): boolean =>
  checkDay < addDays(turn, everyDays) && checkDay >= addDays(turn, -Math.floor(everyDays / 2));

export function dueItems<B extends DueBatch>(run: DueRun<B>, clock: Clock): DueItem<B>[] {
  return run.tasks.map(mirrored).flatMap((task) =>
    task.everyDays === null ? oneTime(run, task, clock) : repeating(run, task, task.everyDays, clock),
  );
}

function latest(timeZone: string, ...moments: Date[]): string {
  return moments.map((m) => dayIn(timeZone, m)).reduce((a, b) => (a > b ? a : b));
}

function oneTime<B extends DueBatch>(run: DueRun<B>, task: DueTask, { today, timeZone }: Clock): DueItem<B>[] {
  const items = new Map<string, DueItem<B>>();
  for (const batch of run.batches) {
    const start = countStart(task.countsFrom, batch, timeZone);
    if (!start) continue;
    const dayOne = dayIn(timeZone, start.startedAt);
    const dayNow = daysBetween(dayOne, today) + 1;
    const last = task.untilDay ?? task.day;
    const lastDate = addDays(dayOne, last - 1);
    const tick = tickOf(task.id, batch.history, start.ticksFrom);

    let status: DueItem<B>["status"];
    if (tick) {
      if (dayIn(timeZone, tick.occurredAt) !== today) continue;
      status = "done";
    } else if (dayNow < task.day) {
      if (task.day - dayNow > DAYS_AHEAD) continue;
      status = "upcoming";
    } else if (dayNow <= last) {
      status = "due";
    } else {
      // Never from before the task, the schedule or the batch was on the run.
      if (lastDate < latest(timeZone, run.scheduleSince, batch.joinedRunAt, task.countsSince)) continue;
      status = "overdue";
    }

    const key = [run.id, task.id, status, dayNow, tick?.taskSkipped === true].join(" ");
    const item = items.get(key);
    if (item) {
      item.batches.push(batch);
      item.isEstimated ||= start.isEstimated;
      if (tick) item.tickIds.push(tick.id);
      continue;
    }
    items.set(key, {
      ...about(run, task),
      key,
      kind: "batches",
      status,
      days: [dayNow, dayNow],
      isEstimated: start.isEstimated,
      date: status === "upcoming" ? addDays(dayOne, task.day - 1) : status === "overdue" ? lastDate : today,
      untilDate: status === "due" && lastDate > today ? lastDate : undefined,
      daysLate: status === "overdue" ? dayNow - last : 0,
      batches: [batch],
      tickIds: tick ? [tick.id] : [],
      isSkipped: tick?.taskSkipped === true,
    });
  }
  return [...items.values()];
}

function repeating<B extends DueBatch>(
  run: DueRun<B>,
  task: DueTask,
  every: number,
  { today, timeZone }: Clock,
): DueItem<B>[] {
  const counted = run.batches.flatMap((batch) => {
    const start = countStart(task.countsFrom, batch, timeZone);
    return start ? [{ batch, dayOne: dayIn(timeZone, start.startedAt), isEstimated: start.isEstimated }] : [];
  });
  if (counted.length === 0) return [];
  const last = task.untilDay ?? task.day;
  const dayOn = (dayOne: string, date: string) => daysBetween(dayOne, date) + 1;
  /** The batches it's for on that day: those whose own day number is in the range. */
  const wanted = (date: string) =>
    counted.filter((c) => dayOn(c.dayOne, date) >= task.day && dayOn(c.dayOne, date) <= last);
  const dayOnes = counted.map((c) => c.dayOne);
  const isTurn = (date: string) => isTurnOn(task, dayOnes, date);
  // One from before its days were changed only counts for the turn it was ticked for.
  const countsSince = dayIn(timeZone, task.countsSince);
  const checkOf = (turn: string) => run.checks.find((c) => c.taskId === task.id && isCheckFor(c.day, turn, every) && (c.day >= turn || c.day >= countsSince));

  const item = (turn: string, status: DueItem<B>["status"], check?: DueCheck): DueItem<B> => {
    const some = wanted(turn);
    const days = some.map((c) => dayOn(c.dayOne, today));
    return {
      ...about(run, task),
      key: [run.id, task.id, status, turn].join(" "),
      kind: "run",
      status,
      days: [Math.min(...days), Math.max(...days)],
      isEstimated: some.some((c) => c.isEstimated),
      date: turn,
      daysLate: status === "overdue" ? daysBetween(turn, today) : 0,
      batches: some.map((c) => c.batch),
      tickIds: check ? [check.id] : [],
      isSkipped: check?.isSkipped === true,
    };
  };

  const items: DueItem<B>[] = [];
  // The latest turn up to today, and the next one after it.
  const back = Array.from({ length: every }, (_, i) => addDays(today, -i)).find(isTurn);
  const checked = back && checkOf(back);
  if (back && checked) {
    if (dayIn(timeZone, checked.checkedAt) === today || back === today) items.push(item(back, "done", checked));
  } else {
    const from = latest(
      timeZone,
      run.scheduleSince,
      task.countsSince,
      // Since its first batch joined.
      counted.map((c) => c.batch.joinedRunAt).reduce((a, b) => (a < b ? a : b)),
    );
    if (back === today) items.push(item(today, "due"));
    // Only the latest one that was missed, so a daily task doesn't pile up.
    const missed = back === today || !back ? addDays(back ?? today, -every) : back;
    if (missed >= from && isTurn(missed) && !checkOf(missed)) items.push(item(missed, "overdue"));
  }
  // A daily one is in every day's list already.
  if (every > 1) {
    const next = Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(today, i + 1)).find(isTurn);
    if (next) items.push(item(next, "upcoming"));
  }
  return items;
}

function about(run: DueRun<DueBatch>, task: DueTask) {
  return {
    runId: run.id,
    runName: run.name,
    taskId: task.id,
    name: task.name,
    checkIn: task.checkIn,
    countsFrom: task.countsFrom,
    onBatches: task.onBatches === true,
  };
}

/** Late first, then by day, then in the order of the schedule. */
export function byDue(a: Pick<DueItem<unknown>, "date" | "daysLate">, b: Pick<DueItem<unknown>, "date" | "daysLate">): number {
  return b.daysLate - a.daysLate || a.date.localeCompare(b.date);
}

/**
 * How many autoflowers get no "days since sown" tasks since the day they were sown isn't known. Veg
 * and flower days are always known, since only a batch's first stage can have an unknown date.
 */
export function unknownSown({ tasks, batches }: Pick<DueRun<DueBatch>, "tasks" | "batches">): number {
  if (!tasks.some((t) => t.countsFrom === "sown")) return 0;
  return batches.filter(
    (b) =>
      b.isAutoflower &&
      b.plantCount > 0 &&
      (b.stage === "Seedling" || b.stage === "Veg" || b.stage === "Flower") &&
      b.history.some((e) => e.type === "sown" && isUnknownStart(e)),
  ).length;
}

/** How many batches in flower get no "before harvest" tasks since nobody said how long they flower (T240). */
export function unknownHarvest({ tasks, batches }: Pick<DueRun<DueBatch>, "tasks" | "batches">): number {
  if (!tasks.some((t) => t.countsFrom === "harvest")) return 0;
  return batches.filter((b) => b.stage === "Flower" && b.plantCount > 0 && !b.flowerTime).length;
}

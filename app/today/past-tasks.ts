import type { CountsFrom } from "../../db/schedule-types";
import { type Clock, daysBetween, isUnknownStart, stagePeriods } from "../batches/day-counter";
import { dayIn } from "../batches/event-time";
import { daysChanged, mirrored, type TaskDays } from "../schedules/task-checks";
import type { FlowerTime } from "../strains/flower-time";
import { addDays, type DueCheck, type DueEvent, harvestDayOne, isCheckFor, isTurnOn, STAGE_OF } from "./due-tasks";

// What a run's schedule asked for so far, and what was done, skipped or missed (T241, T244). Worked
// out from each batch's events and what the schedule said back then, never stored. Used in the browser,
// since days follow the device's calendar. What's due now is in due-tasks.ts.

/** What a task said, from when until when, while its schedule was on the run. */
export type PastWindow = TaskDays & {
  name: string;
  from: Date;
  /** Undefined if it still says so. */
  until?: Date;
  /** Since when it had these days. Earlier than `from` if only its name changed. */
  since: Date;
};
export type PastTask = {
  id: string;
  scheduleName: string;
  /** Still on the run's schedule, so a day can be ticked later. */
  isOpen: boolean;
  onBatches?: boolean;
  /** Oldest first, at least one. */
  windows: PastWindow[];
};
export type PastEvent = DueEvent & { taskName?: string | null; lossCount: number | null };
export type PastBatch = {
  id: string;
  name: string;
  isMother: boolean;
  isAutoflower: boolean;
  startingPlantCount: number;
  joinedRunAt: Date;
  /** Taken out of the run then (T258). What came after isn't the run's. */
  leftRunAt?: Date;
  /** Something can still be logged on it. */
  canNote?: boolean;
  /** Split off another batch then. */
  splitAt?: Date;
  flowerTime?: FlowerTime;
  /** Every event that counts, with those from before a split. Oldest first. */
  history: PastEvent[];
};
export type PastCheck = DueCheck & { taskName: string };
export type PastRun = { id: string; tasks: PastTask[]; batches: PastBatch[]; checks: PastCheck[] };

export type PastEntry = {
  key: string;
  /** "late": missed, but Today still lists it, so it can be ticked there. */
  status: "done" | "skipped" | "missed" | "late";
  /** YYYY-MM-DD: the day it was done, or for a missed one the last day it was on time. */
  date: string;
  /** The batches it was for: one, except for a repeating task. */
  batches: PastBatch[];
  /** Their day numbers on that day, lowest and highest. Undefined if they can't be known. */
  days?: { countsFrom: CountsFrom; low: number; high: number };
  isEstimated: boolean;
  /** What the task said about its days back then. */
  planned?: TaskDays;
  name: string;
  /** Repeating only: the check to take back. */
  checkId?: string;
  /** Repeating only, if it was ticked on a later day: that day. */
  tickedOn?: string;
};
export type PastRow = {
  taskId: string;
  name: string;
  /** Undefined for ticks from a schedule the run never had, e.g. from the batch's run before this one. */
  scheduleName?: string;
  planned?: TaskDays;
  kind: "batches" | "run";
  isOpen: boolean;
  /** Ticking it is also noted on each batch (T243). */
  onBatches?: boolean;
  /** Newest first. */
  entries: PastEntry[];
};

const later = (a: Date, b: Date) => (a > b ? a : b);

/** Everything the task ever said, with from when until when. `versions` are what it said before, oldest first. */
export function taskWindows(
  task: TaskDays & { name: string; createdAt: Date; removedAt: Date | null },
  versions: (TaskDays & { name: string; usedUntil: Date })[],
  plans: { since: Date; until?: Date }[],
): PastWindow[] {
  const said: PastWindow[] = [];
  for (const v of [...versions, { ...task, usedUntil: task.removedAt ?? undefined }]) {
    const before = said.at(-1);
    const from = before?.until ?? task.createdAt;
    const { name, countsFrom, day, untilDay, everyDays } = v;
    const days = { countsFrom, day, untilDay, everyDays };
    said.push({ ...days, name, from, until: v.usedUntil, since: before && !daysChanged(before, days) ? before.since : from });
  }
  return plans.flatMap((plan) =>
    said.flatMap((w) => {
      const from = later(w.from, plan.since);
      const until = [w.until, plan.until].flatMap((d) => d ?? []).reduce<Date | undefined>((a, b) => (a && a < b ? a : b), undefined);
      return until && until <= from ? [] : [{ ...w, from, until, since: later(w.since, plan.since) }];
    }),
  );
}

type Period = {
  dayOne: string;
  /** Its first day, if that isn't day 1: a harvest's days count from long before (T240). */
  startDay?: string;
  /** The day the next stage started, which isn't part of this one. */
  endDay?: string;
  /** Ticks from before that belong to an earlier flower or veg (a reveg). */
  ticksFrom?: Date;
  ticksUntil?: Date;
  isEstimated: boolean;
};

/** When the batch was in the stage a task counts from: twice for a reveg. Never from a day nobody knows. */
export function periodsOf(
  from: CountsFrom,
  batch: Pick<PastBatch, "isMother" | "isAutoflower" | "startingPlantCount" | "flowerTime"> & { history: Pick<PastEvent, "type" | "occurredAt" | "isEstimated" | "notes" | "lossCount">[] },
  timeZone: string,
): Period[] {
  if (from === "harvest") {
    const { flowerTime } = batch;
    if (!flowerTime) return [];
    return periodsOf(flowerTime.isFromSeed ? "sown" : "flower", batch, timeZone).map((p) => ({ ...p, startDay: p.dayOne, dayOne: harvestDayOne(addDays(p.dayOne, flowerTime.min - 1)) }));
  }
  const { history } = batch;
  let left = batch.startingPlantCount;
  const gone = history.find((e) => (left -= e.lossCount ?? 0) <= 0)?.occurredAt;
  const day = (moment: Date) => dayIn(timeZone, moment);
  const endOf = (end: Date | undefined) => {
    const ends = [end, gone].flatMap((e) => (e ? [day(e)] : []));
    return ends.length > 0 ? ends.reduce((a, b) => (a < b ? a : b)) : undefined;
  };
  const all = stagePeriods(history);
  if (from === "sown") {
    const sown = history.find((e) => e.type === "sown");
    if (!batch.isAutoflower || !sown || isUnknownStart(sown)) return [];
    // One count through every stage until the harvest, like countStart.
    const after = all.find((p) => p.stage !== "Seedling" && p.stage !== "Veg" && p.stage !== "Flower");
    return [{ dayOne: day(sown.occurredAt), endDay: endOf(after?.startedAt), isEstimated: sown.isEstimated }];
  }
  // A mother stays in veg, so she gets no veg tasks.
  if (from === "veg" && batch.isMother) return [];
  const own = all.filter((p) => p.stage === STAGE_OF[from]);
  return own.flatMap((p, i) => {
    if (gone && gone < p.startedAt) return [];
    return [
      {
        dayOne: day(p.startedAt),
        endDay: endOf(p.endedAt),
        ticksFrom: own[i - 1]?.endedAt,
        ticksUntil: own[i + 1] && p.endedAt,
        isEstimated: p.isEstimated,
      },
    ];
  });
}

const dayOn = (dayOne: string, date: string) => daysBetween(dayOne, date) + 1;
const daysOnly = ({ countsFrom, day, untilDay, everyDays }: TaskDays): TaskDays => mirrored({ countsFrom, day, untilDay, everyDays });
const isInPeriod = (p: Period, date: string) => date >= (p.startDay ?? p.dayOne) && (!p.endDay || date < p.endDay);

/** One batch's one-time task: what was ticked, and what was missed in each veg or flower. */
function oneTime(task: PastTask, batch: PastBatch, { today, timeZone }: Clock): PastEntry[] {
  const day = (moment: Date) => dayIn(timeZone, moment);
  const { leftRunAt } = batch;
  const ticks = batch.history.filter((e) => e.type === "task" && e.scheduleTaskId === task.id && (!leftRunAt || e.occurredAt < leftRunAt));
  const listed = new Set<string>();
  const entries: PastEntry[] = [];
  const base = { batches: [batch], name: task.windows.at(-1)!.name };
  const ticked = (tick: PastEvent, period?: Period, window?: PastWindow): PastEntry => {
    const date = day(tick.occurredAt);
    const n = period && dayOn(period.dayOne, date);
    return {
      ...base,
      key: tick.id,
      status: tick.taskSkipped ? "skipped" : "done",
      date,
      name: tick.taskName ?? base.name,
      days: window && n !== undefined && n > 0 ? { countsFrom: window.countsFrom, low: n, high: n } : undefined,
      isEstimated: tick.isEstimated || (period?.isEstimated ?? false),
      planned: window && daysOnly(window),
    };
  };

  for (const from of new Set(task.windows.map((w) => w.countsFrom))) {
    for (const period of periodsOf(from, batch, timeZone)) {
      const { dayOne, endDay, ticksFrom, ticksUntil } = period;
      // What it said last while the batch was in that stage. While it still is, only what it says now.
      const window = task.windows.findLast((w) => !endDay || day(w.from) < endDay);
      if (!window || window.countsFrom !== from) continue;
      const tick = ticks.findLast(
        (e) => (!ticksFrom || e.occurredAt >= ticksFrom) && (!ticksUntil || e.occurredAt < ticksUntil),
      );
      if (tick) {
        if (!listed.has(tick.id)) entries.push(ticked(tick, period, window));
        listed.add(tick.id);
        continue;
      }
      // Its days were over already when it got them, e.g. changed for the next run or put back on the
      // run after the miss, so what it said before that decides.
      for (const w of task.windows.slice(0, task.windows.indexOf(window) + 1).toReversed()) {
        if (w.countsFrom !== from) break;
        // The stage ended before it came due.
        if (endDay && addDays(dayOne, w.day - 1) >= endDay) break;
        let last = addDays(dayOne, (w.untilDay ?? w.day) - 1);
        // Cut short, e.g. chopped halfway its window.
        if (endDay && last >= endDay) last = addDays(endDay, -1);
        // Not over yet, or from before the batch joined, or taken off or changed before it was over.
        if (last >= today || last < day(batch.joinedRunAt) || (leftRunAt && last >= day(leftRunAt)) || (w.until && last >= day(w.until))) break;
        if (last < day(w.since)) continue;
        const n = dayOn(dayOne, last);
        entries.push({
          ...base,
          key: `${task.id} ${batch.id} ${last}`,
          name: w.name,
          status: !endDay && task.isOpen && !w.until && !leftRunAt ? "late" : "missed",
          date: last,
          days: { countsFrom: from, low: n, high: n },
          isEstimated: period.isEstimated,
          planned: daysOnly(w),
        });
        break;
      }
    }
  }
  // Also ticks that fit no veg or flower any more, e.g. since the flip was undone.
  for (const tick of ticks) if (!listed.has(tick.id)) entries.push(ticked(tick));
  return entries;
}

/** One job for the whole run: every turn so far, by the batches that were in that stage on each day. */
function repeating(task: PastTask, run: PastRun, { today, timeZone }: Clock): PastEntry[] {
  const day = (moment: Date) => dayIn(timeZone, moment);
  const windows = task.windows.map((w) => ({ ...w, fromDay: day(w.from), untilDay_: w.until && day(w.until) }));
  const windowOn = (date: string) => windows.findLast((w) => w.fromDay <= date && (!w.untilDay_ || date < w.untilDay_));
  const periods = new Map(
    [...new Set(windows.map((w) => w.countsFrom))].map((from) => [
      from,
      run.batches.flatMap((batch) =>
        periodsOf(from, batch, timeZone).map((period) => ({ batch, period, joined: day(batch.joinedRunAt), left: batch.leftRunAt && day(batch.leftRunAt) })),
      ),
    ]),
  );
  /** The batches in that stage, and in the run, on that day. */
  const there = (from: CountsFrom, date: string) =>
    periods.get(from)!.filter((c) => c.joined <= date && (!c.left || date < c.left) && isInPeriod(c.period, date));
  const entry = (date: string, window: PastWindow | undefined): Omit<PastEntry, "key" | "status"> => {
    const wanted = window
      ? there(window.countsFrom, date).filter((c) => {
          const n = dayOn(c.period.dayOne, date);
          return n >= window.day && n <= (window.untilDay ?? window.day);
        })
      : [];
    const numbers = wanted.map((c) => dayOn(c.period.dayOne, date));
    return {
      date,
      batches: wanted.map((c) => c.batch),
      name: window?.name ?? task.windows.at(-1)!.name,
      days: window && wanted.length > 0 ? { countsFrom: window.countsFrom, low: Math.min(...numbers), high: Math.max(...numbers) } : undefined,
      isEstimated: wanted.some((c) => c.period.isEstimated),
      planned: window && daysOnly(window),
    };
  };

  const turns: { date: string; window: PastWindow }[] = [];
  const firstDay = windows.map((w) => w.fromDay).reduce((a, b) => (a < b ? a : b));
  for (let date = firstDay; date <= today; date = addDays(date, 1)) {
    const window = windowOn(date);
    if (!window) continue;
    if (isTurnOn(window, there(window.countsFrom, date).map((c) => c.period.dayOne), date)) turns.push({ date, window });
  }

  const checked = new Set<string>();
  const entries = run.checks
    .filter((c) => c.taskId === task.id)
    .map((check): PastEntry => {
      const turn = turns.findLast((t) => t.date <= check.day);
      if (turn && check.day < addDays(turn.date, turn.window.everyDays ?? 1)) checked.add(turn.date);
      // Also the next one, if the days shifted since (T259).
      const next = turns.find((t) => t.date > check.day);
      if (next && next.window === windowOn(check.day) && isCheckFor(check.day, next.date, next.window.everyDays ?? 1)) checked.add(next.date);
      const tickedOn = day(check.checkedAt);
      return {
        ...entry(check.day, windowOn(check.day)),
        key: check.id,
        status: check.isSkipped ? "skipped" : "done",
        name: check.taskName,
        checkId: check.id,
        tickedOn: tickedOn === check.day ? undefined : tickedOn,
      };
    });
  for (const { date, window } of turns) {
    // Today's own turn isn't missed yet.
    if (date === today || checked.has(date)) continue;
    entries.push({ ...entry(date, window), key: `${task.id} ${date}`, status: "missed" });
  }
  return entries;
}

const newestFirst = (a: PastEntry, b: PastEntry) => b.date.localeCompare(a.date);

/**
 * Every task of the run's schedules with what became of it, in the order of the schedules. With
 * `batchId`, only what was for that batch, also what was ticked on it in a run it was in before.
 */
export function pastRows(run: PastRun, clock: Clock, batchId?: string): PastRow[] {
  const rows = run.tasks.map((t) => ({ ...t, windows: t.windows.map(mirrored) })).map((task): PastRow => {
    const last = task.windows.at(-1)!;
    const isOneTime = last.everyDays === null;
    const entries = isOneTime
      ? run.batches.filter((b) => !batchId || b.id === batchId).flatMap((b) => oneTime(task, b, clock))
      : repeating(task, run, clock).filter((e) => !batchId || e.batches.some((b) => b.id === batchId));
    return {
      taskId: task.id,
      name: last.name,
      scheduleName: task.scheduleName,
      planned: daysOnly(last),
      kind: isOneTime ? "batches" : "run",
      isOpen: task.isOpen,
      onBatches: task.onBatches,
      entries: entries.toSorted(newestFirst),
    };
  });
  const batch = run.batches.find((b) => b.id === batchId);
  if (batch) {
    const known = new Set(run.tasks.map((t) => t.id));
    // Not Map.groupBy, which iPhones before iOS 17.4 don't have.
    const others = new Map<string, PastEvent[]>();
    for (const e of batch.history) {
      if (e.type !== "task" || !e.scheduleTaskId || known.has(e.scheduleTaskId)) continue;
      others.set(e.scheduleTaskId, [...(others.get(e.scheduleTaskId) ?? []), e]);
    }
    for (const [taskId, ticks] of others) {
      const entries = ticks.map((e): PastEntry => ({
        key: e.id,
        status: e.taskSkipped ? "skipped" : "done",
        date: dayIn(clock.timeZone, e.occurredAt),
        batches: [batch],
        name: e.taskName ?? "Task",
        isEstimated: e.isEstimated,
      }));
      rows.push({ taskId, name: entries.at(-1)!.name, kind: "batches", isOpen: false, entries: entries.toSorted(newestFirst) });
    }
  }
  return rows.filter((r) => r.entries.length > 0);
}

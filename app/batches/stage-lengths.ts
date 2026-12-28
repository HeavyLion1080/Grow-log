import { isStart, type Stage } from "./batch-status";
import type { BatchAge } from "./batch-view";
import {
  dayNumber,
  daysBetween,
  daysToRoot,
  hasDayCount,
  isUnknownStart,
  stagePeriods,
  type Clock,
  type DayEvent,
  type NotedEvent,
} from "./day-counter";
import { dayIn } from "./event-time";

// The day counts on a batch's own page. Like in day-counter.ts, every function takes the batch's
// events oldest first, without voided ones, and with its history from before a split. A batch that
// was split keeps its own "split" event, since that's where its days stop.

/** A number of days, or why there isn't one. */
type Days = {
  /** Undefined if the batch's start date is unknown, since the saved one only stands in. */
  days?: number;
  /** Either end is a guess. Only says so of the end if the start is unknown. */
  isEstimated: boolean;
};

export type StageLength = Days & {
  /** The stage, then any after it that were never logged, so nobody knows how the days divide. */
  stages: [Stage, ...Stage[]];
  start: NotedEvent;
  /** Undefined if the batch is still in this stage. Then `days` is today's day number. */
  endedAt?: Date;
};

// The order plants grow in. Seedling and clone are both a first stage.
const ORDER: Partial<Record<Stage, number>> = {
  Seedling: 0,
  Clone: 0,
  Veg: 1,
  Flower: 2,
  Drying: 3,
  // Never dried, so nothing is missing between flower and the freezer.
  Frozen: 3,
  Dried: 4,
};
const LATER_STAGES: Stage[] = ["Veg", "Flower", "Drying"];

/** The stages between two that were logged right after each other, e.g. veg from clone to flower. */
function skippedStages(from: Stage, to: Stage | undefined): Stage[] {
  const start = ORDER[from];
  const end = to && ORDER[to];
  if (start === undefined || end === undefined) return [];
  return LATER_STAGES.filter((s) => ORDER[s]! > start && ORDER[s]! < end);
}

/** Days from one event up to another, or today's day number if there's no end yet. */
function daysFrom(start: NotedEvent, end: DayEvent | undefined, clock: Clock): Days {
  if (isUnknownStart(start)) return { isEstimated: end?.isEstimated ?? false };
  const isEstimated = Boolean(start.isEstimated || end?.isEstimated);
  const days = end
    ? daysBetween(dayIn(clock.timeZone, start.occurredAt), dayIn(clock.timeZone, end.occurredAt))
    : dayNumber(start.occurredAt, clock);
  return { days, isEstimated };
}

/** How long the batch was in each stage it has been in, oldest first. Dried and archived aren't counted. */
export function stageLengths(events: NotedEvent[], clock: Clock): StageLength[] {
  const split = events.find((e) => e.type === "split");
  const periods = stagePeriods(events);
  return periods.flatMap(({ stage, start, end: next }, i) => {
    if (!hasDayCount(stage)) return [];
    const end = next ?? split;
    return [
      {
        stages: [stage, ...skippedStages(stage, periods[i + 1]?.stage)],
        start,
        endedAt: end?.occurredAt,
        ...daysFrom(start, end, clock),
      },
    ];
  });
}

/**
 * The event that started a batch, and the one its total days stop at: its harvest, or a split or
 * archive if that came first. No end while it's growing.
 */
function lifeOf(events: NotedEvent[]): { start: NotedEvent; end?: DayEvent } | undefined {
  const start = events.find((e) => isStart(e.type));
  if (!start) return undefined;
  // The last one, in case it was harvested by mistake and went back to growing.
  const growing = stagePeriods(events).findLast(
    ({ stage }) => hasDayCount(stage) && stage !== "Drying",
  );
  return { start, end: growing?.end ?? events.find((e) => e.type === "split") };
}

/**
 * Days since the batch was sown or cloned. Stops on the day it was harvested, or split or archived
 * if that came first. Until then it's today's day number, and the day it started is day 1.
 */
export function totalDays(
  events: NotedEvent[],
  clock: Clock,
): (Days & { start: NotedEvent; endedAt?: Date }) | undefined {
  const life = lifeOf(events);
  if (!life) return undefined;
  const { start, end } = life;
  return { start, endedAt: end?.occurredAt, ...daysFrom(start, end, clock) };
}

/** What the Batches page needs to work out the same days on the device (`ageDays` in batch-view.ts). */
export function ageOf(events: NotedEvent[]): BatchAge | undefined {
  const life = lifeOf(events);
  if (!life) return undefined;
  const { start, end } = life;
  return {
    type: start.type,
    startedAt: isUnknownStart(start) ? undefined : start.occurredAt,
    endedAt: end?.occurredAt,
    endType: end?.type,
    isEstimated: Boolean(start.isEstimated || end?.isEstimated),
  };
}

export type Rooting = Days & { status: "rooted" | "not yet" | "not rooted" | "not logged" };

/** Days to root, or why there are none. Undefined for a batch that wasn't cloned. */
export function rooting(events: NotedEvent[], timeZone: string): Rooting | undefined {
  const cloned = events.find((e) => e.type === "cloned");
  if (!cloned) return undefined;
  const rooted = events.find((e) => e.type === "rooted");
  if (rooted) {
    return {
      status: "rooted",
      days: isUnknownStart(cloned) ? undefined : daysToRoot(events, timeZone),
      isEstimated: Boolean(cloned.isEstimated || rooted.isEstimated),
    };
  }
  const hasMovedOn = stagePeriods(events).some(
    ({ stage }) => stage !== "Clone" && stage !== "Archived",
  );
  const hasEnded = events.some((e) => e.type === "split" || e.type === "archived");
  const status = hasMovedOn ? "not logged" : hasEnded ? "not rooted" : "not yet";
  return { status, isEstimated: false };
}

import { isStart, type Stage } from "./batch-status";
import {
  dayNumber,
  daysBetween,
  daysToRoot,
  hasDayCount,
  stagePeriods,
  type Clock,
  type DayEvent,
} from "./day-counter";
import { dayIn } from "./event-time";
import { isStartUnknown } from "./existing-steps";

// The day counts on a batch's own page. Like in day-counter.ts, every function takes the batch's
// events oldest first, without voided ones, and with its history from before a split. A batch that
// was split keeps its own "split" event, since that's where its days stop.
type NotedEvent = DayEvent & { notes: string | null };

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

const isUnknown = (event: NotedEvent) =>
  isStart(event.type) &&
  isStartUnknown({ notes: event.notes, isEstimated: event.isEstimated ?? false });

/** Days from one event up to another, or today's day number if there's no end yet. */
function daysFrom(start: NotedEvent, end: DayEvent | undefined, clock: Clock): Days {
  if (isUnknown(start)) return { isEstimated: end?.isEstimated ?? false };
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
 * Days since the batch was sown or cloned. Stops on the day it was harvested, or split or archived
 * if that came first. Until then it's today's day number, and the day it started is day 1.
 */
export function totalDays(
  events: NotedEvent[],
  clock: Clock,
): (Days & { start: NotedEvent; endedAt?: Date }) | undefined {
  const start = events.find((e) => isStart(e.type));
  if (!start) return undefined;
  // The last one, in case it was harvested by mistake and went back to growing.
  const growing = stagePeriods(events).findLast(
    ({ stage }) => hasDayCount(stage) && stage !== "Drying",
  );
  const end = growing?.end ?? events.find((e) => e.type === "split");
  return { start, endedAt: end?.occurredAt, ...daysFrom(start, end, clock) };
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
      days: isUnknown(cloned) ? undefined : daysToRoot(events, timeZone),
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

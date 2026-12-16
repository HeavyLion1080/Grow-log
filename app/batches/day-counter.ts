import type { EventType } from "@/db/event-types";
import { stageAfter, type Stage } from "./batch-status";
import { dayIn } from "./event-time";

// Every function here takes a batch's events the way batchStatus does: oldest first, voided ones
// dropped by activeEvents, and for a batch made by a split, starting with the original's events.
export type DayEvent = { type: EventType; occurredAt: Date; isEstimated?: boolean };

/** Which day it is for the grower. Days change at midnight on their device, not on the server. */
export type Clock = { today: string; timeZone: string };

type StagePeriod = { stage: Stage; startedAt: Date; isEstimated: boolean; endedAt?: Date };

/** Whole days from one calendar day (YYYY-MM-DD) to another. Clock changes don't affect it. */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/**
 * Each stage the batch has been in, oldest first. Logging the stage it's already in again
 * changes nothing, but going back to an earlier stage starts a new period.
 */
function stagePeriods(events: DayEvent[]): StagePeriod[] {
  const periods: StagePeriod[] = [];
  for (const { type, occurredAt, isEstimated = false } of events) {
    const stage = stageAfter(type);
    const current = periods.at(-1);
    if (!stage || stage === current?.stage) continue;
    if (current) current.endedAt = occurredAt;
    periods.push({ stage, startedAt: occurredAt, isEstimated });
  }
  return periods;
}

/** When the batch's current stage started. */
export function stageStartedAt(events: DayEvent[]): Date | undefined {
  return stagePeriods(events).at(-1)?.startedAt;
}

/** True if the date the batch's current stage started is a guess, so its day number is too. */
export function isStageStartEstimated(events: DayEvent[]): boolean {
  return stagePeriods(events).at(-1)?.isEstimated ?? false;
}

/** Today's day number, counting the day of `startedAt` as day 1. */
export function dayNumber(startedAt: Date, { today, timeZone }: Clock): number {
  return daysBetween(dayIn(timeZone, startedAt), today) + 1;
}

/** Today's day number since the batch was sown or cloned. That day is day 1. */
export function daysSinceStart(events: DayEvent[], clock: Clock): number | undefined {
  const start = events.find((e) => e.type === "sown" || e.type === "cloned");
  return start && dayNumber(start.occurredAt, clock);
}

/**
 * Days from cloned to rooted, or undefined for seed batches and clones that haven't rooted.
 * It's a length of time, so the first day isn't counted: cloned on the 1st, rooted on the 11th is 10.
 */
export function daysToRoot(events: DayEvent[], timeZone: string): number | undefined {
  const cloned = events.find((e) => e.type === "cloned");
  const rooted = events.find((e) => e.type === "rooted");
  if (!cloned || !rooted) return undefined;
  return daysBetween(dayIn(timeZone, cloned.occurredAt), dayIn(timeZone, rooted.occurredAt));
}

/**
 * Days in a stage, or undefined if the batch was never logged in it. While the batch is in the
 * stage, this is today's day number. Once it's over, the day the next stage started belongs to
 * that next stage, so no day counts twice. If the batch was in it more than once, the latest counts.
 */
export function daysInStage(events: DayEvent[], stage: Stage, clock: Clock): number | undefined {
  const period = stagePeriods(events).findLast((p) => p.stage === stage);
  if (!period) return undefined;
  if (!period.endedAt) return dayNumber(period.startedAt, clock);
  return daysBetween(
    dayIn(clock.timeZone, period.startedAt),
    dayIn(clock.timeZone, period.endedAt),
  );
}

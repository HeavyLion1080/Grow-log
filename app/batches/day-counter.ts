import type { EventType } from "@/db/event-types";
import { nextStage, isPutAway, isStart, stageAfter, type Stage } from "./batch-status";
import { dayIn } from "./event-time";
import { isStartUnknown } from "./existing-steps";
import { isLaterStep, isStep } from "./stage-order";

// Every function here takes a batch's events the way batchStatus does: oldest first, voided ones
// dropped by activeEvents, and for a batch made by a split, starting with the original's events.
export type DayEvent = { type: EventType; occurredAt: Date; isEstimated?: boolean };

/** Needed where an unknown start matters, since only its notes say that it's unknown. */
export type NotedEvent = DayEvent & { notes: string | null };

/** True if this event started the batch on a date that only stands in for an unknown one. */
export function isUnknownStart({ type, notes, isEstimated = false }: NotedEvent): boolean {
  return isStart(type) && isStartUnknown({ notes, isEstimated });
}

/** Which day it is for the grower. Days change at midnight on their device, not on the server. */
export type Clock = { today: string; timeZone: string };

export type StagePeriod<T extends DayEvent = DayEvent> = {
  stage: Stage;
  startedAt: Date;
  isEstimated: boolean;
  /** The event that started it. */
  start: T;
  endedAt?: Date;
  /** The event that started the next stage. */
  end?: T;
};

/** Whole days from one calendar day (YYYY-MM-DD) to another. Clock changes don't affect it. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/**
 * Each stage the batch has been in, oldest first. Logging the stage it's already in again
 * changes nothing, but going back to an earlier stage starts a new period.
 */
export function stagePeriods<T extends DayEvent>(events: T[]): StagePeriod<T>[] {
  const periods: StagePeriod<T>[] = [];
  for (const event of events) {
    const { type, occurredAt, isEstimated = false } = event;
    const current = periods.at(-1);
    const stage = nextStage(current?.stage, type);
    if (!stage || stage === current?.stage) continue;
    if (current) {
      current.endedAt = occurredAt;
      current.end = event;
    }
    periods.push({ stage, startedAt: occurredAt, isEstimated, start: event });
  }
  return periods;
}

/**
 * When the batch's current stage started. Undefined if it has no stage yet, or if it's still in its
 * first one and the start date is unknown, since a day number from the saved date would be wrong.
 */
export function stageStartedAt(events: NotedEvent[]): Date | undefined {
  const current = stagePeriods(events).at(-1);
  return current && !isUnknownStart(current.start) ? current.startedAt : undefined;
}

/**
 * True if days are counted in this stage. Dried and Archived are where a batch ends up, not
 * stages to count days in.
 */
export function hasDayCount(stage: Stage): boolean {
  return !isPutAway(stage) && stage !== "Archived";
}

/** The event that started a batch's current stage, and the stage events next to it. */
export type StageStart = {
  eventId: string;
  type: EventType;
  previous?: { type: EventType; occurredAt: Date };
  /** The same stage logged again, which would start it if this event went later. */
  next?: { occurredAt: Date };
};

/** Finds the event that started the batch's current stage. */
export function currentStageStart(events: (DayEvent & { id: string })[]): StageStart | undefined {
  const stageEvents = events.filter((e) => stageAfter(e.type));
  const stage = stageEvents.length > 0 && stageAfter(stageEvents.at(-1)!.type);
  if (!stage) return undefined;
  const index = stageEvents.findLastIndex((e) => stageAfter(e.type) !== stage) + 1;
  const pick = (e?: DayEvent) => e && { type: e.type, occurredAt: e.occurredAt };
  return {
    eventId: stageEvents[index].id,
    type: stageEvents[index].type,
    previous: pick(stageEvents[index - 1]),
    next: pick(stageEvents[index + 1]),
  };
}

/**
 * True if the event would still start the current stage with its date changed to `day`
 * (YYYY-MM-DD). Follows how fixEventDate places it: in grow order among that day's stages.
 */
export function stillStartsStage(
  { type, previous, next }: StageStart,
  day: string,
  timeZone: string,
): boolean {
  if (next && day > dayIn(timeZone, next.occurredAt)) return false;
  // Nothing can go before the batch's start: it's refused, or a guessed start moves back.
  if (!previous || !isStep(previous.type)) return true;
  const previousDay = dayIn(timeZone, previous.occurredAt);
  if (day !== previousDay) return day > previousDay;
  return !(isStep(type) && isLaterStep(previous.type, type));
}

/** Which week a day number is in. Days 1 to 7 are week 1, so days 22 to 28 are week 4. */
export function weekNumber(day: number): number {
  return Math.floor((day - 1) / 7) + 1;
}

/**
 * A stage and its day number, e.g. "Flower day 22 (week 4)". Only veg and flower show the week,
 * since growers count the other stages in days. Just the stage if its days aren't counted.
 */
export function stageDayLabel(stage: Stage, day: number): string {
  if (!hasDayCount(stage)) return stage;
  const hasWeek = stage === "Veg" || stage === "Flower";
  return `${stage} day ${day}${hasWeek ? ` (week ${weekNumber(day)})` : ""}`;
}

/**
 * The day of a stage several batches are in, e.g. a level's range on Home (T182):
 * "Seedling day 9" if they're all on it, else "Veg day 12 to 14 (week 2)", or "Flower day 20 to
 * 23 (weeks 3 to 4)" across a week. Veg and flower show the week, like `stageDayLabel`. `days`
 * leaves out batches whose start date is unknown; with none left, it says the start is unknown.
 */
export function stageDayRangeLabel(stage: Stage, days: number[]): string {
  if (!hasDayCount(stage)) return stage;
  if (days.length === 0) return `${stage} (start date unknown)`;
  const [low, high] = [Math.min(...days), Math.max(...days)];
  if (low === high) return stageDayLabel(stage, low);
  const range = `${stage} day ${low} to ${high}`;
  if (stage !== "Veg" && stage !== "Flower") return range;
  const [first, last] = [weekNumber(low), weekNumber(high)];
  return `${range} (${first === last ? `week ${first}` : `weeks ${first} to ${last}`})`;
}

/**
 * Which of a level's batches its day range is from, and what follows it: kept mothers are left out
 * and counted, e.g. " + 2 mothers", so one doesn't stretch the range (T189). With only mothers it's
 * their range, and nothing follows.
 */
export function rangedStarts<T extends { isKeptMother?: boolean }>(
  starts: T[],
): { ranged: T[]; suffix: string } {
  const others = starts.filter((s) => !s.isKeptMother);
  const mothers = starts.length - others.length;
  if (mothers === 0 || others.length === 0) return { ranged: starts, suffix: "" };
  return { ranged: others, suffix: ` + ${mothers} ${mothers === 1 ? "mother" : "mothers"}` };
}

/** An autoflower's total age, e.g. "Day 60 since sown (week 9)". The day it was sown is day 1. */
export function ageLabel(day: number): string {
  return `Day ${day} since sown (week ${weekNumber(day)})`;
}

/**
 * The sown event an autoflower's age counts from. Undefined for a seedling, whose day count is
 * already its age, and once it's harvested. Also if it was grown from a clone, or if the grower
 * didn't know when it was sown, since the age would be wrong.
 */
export function ageStart<T extends NotedEvent>(events: T[]): T | undefined {
  const stage = stagePeriods(events).at(-1)?.stage;
  if (stage !== "Veg" && stage !== "Flower") return undefined;
  const sown = events.find((e) => e.type === "sown");
  return sown && !isUnknownStart(sown) ? sown : undefined;
}

/** True if the date the batch's current stage started is a guess, so its day number is too. */
export function isStageStartEstimated(events: DayEvent[]): boolean {
  return stagePeriods(events).at(-1)?.isEstimated ?? false;
}

/** Today's day number, counting the day of `startedAt` as day 1. */
export function dayNumber(startedAt: Date, { today, timeZone }: Clock): number {
  return daysBetween(dayIn(timeZone, startedAt), today) + 1;
}

/**
 * How long ago a clone rooted, e.g. "Rooted 6 days ago". Said as "ago", since it's a length of time
 * and not a stage day: the day it rooted is "today", not day 1.
 */
export function rootedLabel(rootedAt: Date, { today, timeZone }: Clock): string {
  const days = daysBetween(dayIn(timeZone, rootedAt), today);
  // Noon UTC can be tomorrow in some time zones.
  if (days <= 0) return "Rooted today";
  return `Rooted ${days} ${days === 1 ? "day" : "days"} ago`;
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

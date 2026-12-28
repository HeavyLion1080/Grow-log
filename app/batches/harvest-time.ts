import { isHarvest } from "./batch-status";
import { addDays } from "../today/due-tasks";
import { MAX_FLOWER_DAYS, MIN_FLOWER_DAYS, type FlowerTime } from "../strains/flower-time";
import type { Stage } from "./batch-status";
import { daysBetween, isUnknownStart, type Clock, type NotedEvent } from "./day-counter";
import { dayIn } from "./event-time";
import { formatCalendarDay } from "./format-day";

// The expected harvest date (T47), worked out in the browser from the flip, or the day an autoflower
// was sown, and never stored. No server-only imports.

export type HarvestBatch = {
  stage?: Stage;
  plantCount: number;
  stageStartedAt?: Date;
  isStageStartEstimated: boolean;
  /** Autoflowers only, and only if that day is known. */
  sown?: { occurredAt: Date; isEstimated: boolean };
  /** Its pheno's own time, or the strain's. */
  flowerTime?: FlowerTime;
};

/**
 * The calendar days it's ready from and to, or undefined if something isn't known. Only from the flip on,
 * but an autoflower's counts from the day it was sown, so that one is known in veg too (T276).
 */
export function expectedHarvest(b: HarvestBatch, timeZone: string) {
  if (b.plantCount === 0 || !b.flowerTime) return undefined;
  if (b.stage !== "Flower" && !(b.flowerTime.isFromSeed && (b.stage === "Seedling" || b.stage === "Veg"))) return undefined;
  const start = b.flowerTime.isFromSeed ? b.sown?.occurredAt : b.stageStartedAt;
  if (!start) return undefined;
  const day = dayIn(timeZone, start);
  // The day it starts is day 1, so day 53 is 52 days later.
  return {
    from: addDays(day, b.flowerTime.min - 1),
    to: addDays(day, b.flowerTime.max - 1),
    isEstimated: (b.flowerTime.isFromSeed ? b.sown?.isEstimated : b.isStageStartEstimated) ?? false,
  };
}

/** The flower days, or days since sown for an autoflower, a pheno's batches were harvested on, lowest first. Without the ones that count from a guess. */
export function pastHarvestDays(histories: NotedEvent[][], isAutoflower: boolean, timeZone: string): number[] {
  return histories
    .flatMap((history) => {
      const cut = history.findIndex((e) => isHarvest(e.type));
      const start = history.slice(0, Math.max(cut, 0)).findLast((e) => (isAutoflower ? e.type === "sown" : e.type === "flipped"));
      if (!start || start.isEstimated || history[cut].isEstimated || isUnknownStart(start)) return [];
      return [daysBetween(dayIn(timeZone, start.occurredAt), dayIn(timeZone, history[cut].occurredAt)) + 1];
    })
    .filter((n) => n >= MIN_FLOWER_DAYS && n <= MAX_FLOWER_DAYS)
    .sort((a, b) => a - b);
}

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** "Harvest expected Feb 9, 2026 to Feb 16, 2026 · 12 to 19 days left" */
export function harvestText({ from, to }: { from: string; to: string }, { today }: Pick<Clock, "today">): string {
  const [first, last] = [daysBetween(today, from), daysBetween(today, to)];
  if (last < 0) return `Harvest was expected by ${formatCalendarDay(to)}, ${days(-last)} ago, check the trichomes`;
  if (first <= 0) {
    return from === to || last === 0
      ? "Harvest expected today, check the trichomes"
      : `In its harvest window until ${formatCalendarDay(to)}, check the trichomes`;
  }
  return from === to
    ? `Harvest expected ${formatCalendarDay(from)} · ${days(first)} left`
    : `Harvest expected ${formatCalendarDay(from)} to ${formatCalendarDay(to)} · ${first} to ${days(last)} left`;
}

/** Only what HarvestExpected needs, so a page doesn't send the whole batch. */
export const toHarvestBatch = ({ stage, plantCount, stageStartedAt, isStageStartEstimated, sown, flowerTime }: HarvestBatch): HarvestBatch => ({
  stage, plantCount, stageStartedAt, isStageStartEstimated,
  sown: sown && { occurredAt: sown.occurredAt, isEstimated: sown.isEstimated },
  flowerTime,
});

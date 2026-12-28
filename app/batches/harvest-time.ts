import { addDays } from "../today/due-tasks";
import type { FlowerTime } from "../strains/flower-time";
import type { Stage } from "./batch-status";
import { daysBetween, type Clock } from "./day-counter";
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

/** The calendar days it's ready from and to, or undefined if it isn't in flower or something isn't known. */
export function expectedHarvest(b: HarvestBatch, timeZone: string) {
  if (b.stage !== "Flower" || b.plantCount === 0 || !b.flowerTime) return undefined;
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

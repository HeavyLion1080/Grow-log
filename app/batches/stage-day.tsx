"use client";

import type { Stage } from "./batch-status";
import { ageLabel, dayNumber, hasDayCount, stageDayLabel } from "./day-counter";
import { EstimatedTag } from "./estimated-tag";
import { deviceTimeZone, useToday } from "./use-today";

/**
 * A batch's stage and what day of it today is, e.g. "Flower day 22 (week 4)". Without `startedAt`
 * its start date is unknown, so it says that instead of a day.
 */
export function StageDay({
  stage,
  startedAt,
  isEstimated,
}: {
  stage?: Stage;
  startedAt?: Date;
  /** The date the stage started is a guess. */
  isEstimated: boolean;
}) {
  // Empty on the server, so the day is filled in once the page loads on the device.
  const today = useToday();

  if (!stage) return <span>No stage yet</span>;
  if (!hasDayCount(stage)) return <span>{stage}</span>;
  if (!startedAt) return <span>{stage} (start date unknown)</span>;
  if (!today) return <span>{stage}</span>;
  return (
    <span>
      {stageDayLabel(stage, dayNumber(startedAt, { today, timeZone: deviceTimeZone() }))}
      {isEstimated && <EstimatedTag />}
    </span>
  );
}

/** An autoflower's total age, e.g. "Day 60 since sown (week 9)". */
export function AutoflowerAge({ sownAt, isEstimated }: { sownAt: Date; isEstimated: boolean }) {
  // Empty on the server, like in StageDay.
  const today = useToday();

  if (!today) return null;
  return (
    <p className="text-sm text-zinc-600 dark:text-zinc-400">
      {ageLabel(dayNumber(sownAt, { today, timeZone: deviceTimeZone() }))}
      {isEstimated && <EstimatedTag />}
    </p>
  );
}

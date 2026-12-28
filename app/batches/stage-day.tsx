"use client";

import type { Stage } from "./batch-status";
import {
  ageLabel,
  dayNumber,
  hasDayCount,
  rangedStarts,
  rootedLabel,
  stageDayLabel,
  stageDayRangeLabel,
} from "./day-counter";
import { EstimatedTag } from "./estimated-tag";
import { tagClass } from "./tag-class";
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

/**
 * That a clone rooted, and how long ago, to know when to transplant it or move it to veg (T55). A
 * mother stays a mother, so hers only says "Rooted".
 */
export function RootedTag({
  rooted,
  isMother,
}: {
  rooted?: { occurredAt: Date; isEstimated: boolean };
  isMother: boolean;
}) {
  // Empty on the server, like in StageDay.
  const today = useToday();

  if (!rooted || !today || isMother) return <span className={tagClass}>Rooted</span>;
  return (
    <span>
      <span className={tagClass}>
        {rootedLabel(rooted.occurredAt, { today, timeZone: deviceTimeZone() })}
      </span>
      {rooted.isEstimated && <EstimatedTag />}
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

/**
 * The stage and day of several batches on one line, e.g. a level's range on Home (T182): "Veg day 12
 * to 14 (week 2)". Batches whose start date is unknown are counted on their own, and so are kept
 * mothers (T189).
 */
export function StageDayRange({
  stage,
  starts,
}: {
  stage?: Stage;
  starts: { startedAt?: Date; isEstimated: boolean; isKeptMother?: boolean }[];
}) {
  // Empty on the server, like in StageDay.
  const today = useToday();

  if (!stage) return <span>No stage yet</span>;
  const { ranged, suffix } = rangedStarts(starts);
  const known = ranged.filter((s) => s.startedAt !== undefined);
  if (!hasDayCount(stage) || (!today && known.length > 0)) return <span>{stage}</span>;
  const clock = today ? { today, timeZone: deviceTimeZone() } : undefined;
  const days = clock ? known.map((s) => dayNumber(s.startedAt!, clock)) : [];
  const unknown = ranged.length - known.length;
  return (
    <span>
      {stageDayRangeLabel(stage, days)}
      {known.some((s) => s.isEstimated) && <EstimatedTag />}
      {suffix}
      {unknown > 0 && known.length > 0 && ` · ${unknown} with start date unknown`}
    </span>
  );
}

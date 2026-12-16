"use client";

import type { Stage } from "./batch-status";
import { dayNumber } from "./day-counter";
import { deviceTimeZone, useToday } from "./use-today";

/** A batch's stage and what day of it today is, e.g. "Flower day 21". */
export function StageDay({ stage, startedAt }: { stage?: Stage; startedAt?: Date }) {
  // Empty on the server, so the day is filled in once the page loads on the device.
  const today = useToday();

  if (!stage) return <span>No stage yet</span>;
  // Dried and Archived are where a batch ends up, not stages to count days in.
  const hasDays = stage !== "Dried" && stage !== "Archived";
  if (!hasDays || !startedAt || !today) return <span>{stage}</span>;
  return (
    <span>
      {stage} day {dayNumber(startedAt, { today, timeZone: deviceTimeZone() })}
    </span>
  );
}

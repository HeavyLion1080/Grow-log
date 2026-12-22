"use client";

import { EstimatedTag } from "../batches/estimated-tag";
import { formatDay } from "../batches/moved-start-note";
import { useToday } from "../batches/use-today";

/**
 * "Last harvested Dec 3, 2026" on a strain's card (T166). The day follows the device's calendar,
 * so it only shows once the page is in the browser, like the timeline's dates.
 */
export function LastHarvest({ at, isEstimated }: { at: number; isEstimated: boolean }) {
  const today = useToday();
  if (!today) return null;
  return (
    <p className="text-sm text-zinc-600 dark:text-zinc-400">
      Last harvested {formatDay(new Date(at))}
      {isEstimated && <EstimatedTag />}
    </p>
  );
}

"use client";

import { EstimatedTag } from "./estimated-tag";
import type { HarvestBatch } from "./harvest-time";
import { deviceTimeZone, useToday } from "./use-today";
import { freesSoon, soonText } from "./zone-soon";

/**
 * What follows a count of free zones: ", 2 more after harvests by Jan 10, 2027" (T177). For a room it
 * also says how many flowering zones aren't counted, since nothing says when they're ready.
 */
export function FreeSoon({
  zones,
  isRoom,
  isFull,
}: {
  zones: HarvestBatch[][];
  isRoom?: boolean;
  /** Nothing is free now. */
  isFull: boolean;
}) {
  // Empty on the server, which doesn't know the device's day.
  const today = useToday();
  if (!today) return null;
  const soon = freesSoon(zones, { today, timeZone: deviceTimeZone() });
  const text = soonText(soon, today, isFull);
  return (
    <>
      {text.harvests && `, ${text.harvests}`}
      {soon.isEstimated && <EstimatedTag />}
      {text.drying && `, ${text.drying}`}
      {isRoom && soon.unknown > 0 && ` (${soon.unknown} in flower with no expected harvest)`}
    </>
  );
}

"use client";

import { EstimatedTag } from "./estimated-tag";
import { expectedHarvest, harvestText, type HarvestBatch } from "./harvest-time";
import { deviceTimeZone, useToday } from "./use-today";

/** When a batch in flower should be ready, and the days left (T47). Nothing if that isn't known. */
export function HarvestExpected({ batch, note }: { batch: HarvestBatch; note?: string }) {
  // Empty on the server, which doesn't know the device's day.
  const today = useToday();
  const expected = today ? expectedHarvest(batch, deviceTimeZone()) : undefined;
  if (!expected) return null;
  return (
    <p className="text-sm text-zinc-600 dark:text-zinc-400">
      {harvestText(expected, { today })}
      {expected.isEstimated && <EstimatedTag />}
      {note && <span className="block text-zinc-500">{note}</span>}
    </p>
  );
}

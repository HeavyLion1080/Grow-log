import { isCurrent, isHarvest, type Stage } from "../batches/batch-status";

// What the Strains page works out from a strain's batches (T166). Plain functions, never stored.

type FactBatch = {
  isSplitUndone: boolean;
  splitInto?: unknown;
  stage?: Stage;
  isMother: boolean;
  plantCount: number;
  /** Events that still count, oldest first, as `loadBatches` gives them. */
  history: { type: string; occurredAt: Date; isEstimated: boolean }[];
};

/**
 * A current batch the grower tagged as a mother (T170): the tag is all it takes, whatever its stage
 * or plants left, like the Batches page's mother filter. Archived and split ones don't count.
 */
export function hasMotherOf(batches: FactBatch[]): boolean {
  return batches.some((b) => isCurrent(b) && b.isMother);
}

/**
 * The strain's latest harvest that counts. Archived batches count; batches from an undone split
 * don't. A harvested batch can't be split, so no harvest is carried over twice. On the same time,
 * the one saved later wins, since history is sorted by when it happened, then when it was saved.
 */
export function lastHarvestOf(
  batches: FactBatch[],
): { at: number; isEstimated: boolean } | undefined {
  let last: { at: number; isEstimated: boolean } | undefined;
  for (const b of batches.filter((b) => !b.isSplitUndone)) {
    for (const e of b.history) {
      if (!isHarvest(e.type)) continue;
      const at = e.occurredAt.getTime();
      if (!last || at >= last.at) last = { at, isEstimated: e.isEstimated };
    }
  }
  return last;
}

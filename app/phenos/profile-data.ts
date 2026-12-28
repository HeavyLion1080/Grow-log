import type { loadBatches } from "../batches/batch-data";
import type { ProfileBatch } from "./pheno-profile";

type Batch = Awaited<ReturnType<typeof loadBatches>>["batches"][number];

/**
 * A pheno's batches that count for its averages: archived ones too, but not from an undone split, and
 * not a split original, since the batches it was split into carry its history.
 */
export function batchesOfPheno(batches: Batch[], phenoId: string): Batch[] {
  return batches.filter((b) => b.phenoId === phenoId && !b.isSplitUndone && !b.splitInto);
}

const AFTER_SEEDS: readonly string[] = ["smoke_review", "sample_weight", "trimmed", "cured", "washed", "pressed"];

/** Only what the averages need, not the whole batch. */
export function toProfile({ id, yieldPlants, isAutoflower, isMother, space, history: all, pollinated }: Batch): ProfileBatch {
  // Seeds add weight and change the buds (T118), so a seeded batch keeps only what's from before them.
  // Reversed all over, it made pollen sacs instead of buds (T337).
  const isReversed = all.some((e) => e.type === "reversed" && !e.detail);
  const history = pollinated?.isLeftOut || isReversed ? all.filter((e) => !AFTER_SEEDS.includes(e.type)).map((e) => ({ ...e, weightGrams: null })) : all;
  return {
    id,
    startingPlantCount: yieldPlants,
    isAutoflower,
    isMother,
    space,
    history: history.map((e) => ({
      id: e.id,
      type: e.type,
      occurredAt: e.occurredAt,
      isEstimated: e.isEstimated,
      notes: e.notes,
      lossCount: e.lossCount,
      weightGrams: e.weightGrams,
      weighedAs: e.weighedAs,
      trimGrams: e.trimGrams,
      larfGrams: e.larfGrams,
      outGrams: e.outGrams,
      heightCm: e.heightCm,
      aspect: e.aspect,
      detail: e.detail,
      score: e.score,
      review: e.review,
    })),
  };
}

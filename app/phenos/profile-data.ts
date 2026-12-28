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

/** Only what the averages need, not the whole batch. */
export function toProfile({ id, yieldPlants, isAutoflower, isMother, space, history }: Batch): ProfileBatch {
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

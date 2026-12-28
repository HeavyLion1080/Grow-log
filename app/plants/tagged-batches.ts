import type { TaggedPlant } from "./tagged-data";

type Batch = { id: string; label: string; plantCount: number; isHarvested: boolean; tagged: TaggedPlant[] };

/** Only the batches with a plant that's different, and only what the question shows. For `TaggedProvider`. */
export const taggedBatches = (batches: Batch[]): Batch[] =>
  batches.filter((b) => b.tagged.length > 0).map(({ id, label, plantCount, isHarvested, tagged }) => ({ id, label, plantCount, isHarvested, tagged }));

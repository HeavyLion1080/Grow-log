/** e.g. "1 batch" or "6 batches". */
export function batchCount(batches: number): string {
  return `${batches} ${batches === 1 ? "batch" : "batches"}`;
}

/** e.g. "6 batches (48 plants)", since growers check a move or a harvest by counting plants (T102). */
export function batchAndPlantCount(batches: number, plants: number): string {
  return `${batchCount(batches)} (${plantCountLabel(plants)})`;
}

/** e.g. "1 plant" or "48 plants". */
export function plantCountLabel(plants: number): string {
  return `${plants} ${plants === 1 ? "plant" : "plants"}`;
}

/** The plants left in several batches together. */
export function plantTotal(batches: { plantCount: number }[]): number {
  return batches.reduce((sum, b) => sum + b.plantCount, 0);
}

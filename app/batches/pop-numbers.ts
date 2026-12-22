import { MAX_PHENO_NUMBER, numberList, phenoRange } from "../strains/pheno-range";

export { numberList };

// Which pheno numbers a seed pop gets (T92). Shared by the form (browser) and the server action.

/**
 * The numbers for `count` seeds: always after the strain's highest number, whether or not those
 * phenos have batches, since a number is never used for another plant. Or an error message.
 */
export function popNumbers(highest: number, count: number): number[] | string {
  const checked = phenoRange(1, count);
  if (typeof checked === "string") return checked;
  if (highest + count > MAX_PHENO_NUMBER) {
    return `Pops go on after this strain's highest pheno, #${highest}, and numbers go up to #${MAX_PHENO_NUMBER}, so there's room for ${Math.max(0, MAX_PHENO_NUMBER - highest)} more.`;
  }
  return phenoRange(highest + 1, count);
}

/** What the form says before saving. */
export function popPreview(numbers: number[]): string {
  return numbers.length === 1
    ? `Makes pheno ${numberList(numbers)}, with a batch of 1 plant.`
    : `Makes phenos ${numberList(numbers)}, each with a batch of 1 plant.`;
}

/** What it says after saving. */
export function popAdded(numbers: number[]): string {
  return `Added ${numbers.length === 1 ? "pheno" : "phenos"} ${numberList(numbers)}.`;
}

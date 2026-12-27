import type { Origin } from "../../db/origins";
import { MAX_PHENO_NUMBER, numberList, phenoRange } from "../strains/pheno-range";

export { numberList };

// Which pheno numbers a seed pop gets (T92, T206). Shared by the forms (browser) and the server
// actions, so what a form shows is what gets saved.

export type PhenoNumbering = {
  /** The highest number that came from seed, or 0. A pop goes on after it. */
  lastSeed: number;
  /** The strain's numbers after that one, e.g. a cut's. A pop skips them. */
  taken: number[];
};

/**
 * True if a pheno counts as a cut from someone else because the grower marked it (T216). Not once a
 * batch on it was sown, e.g. by an edit: then it came from seed, whatever it was marked as.
 */
export const isMarkedCut = (p: { isCut: boolean }, isSown: boolean) => p.isCut && !isSown;

/**
 * Where a strain's pops go on (T206). A pheno with a sown batch came from seed. On a strain added as
 * a clone, the others are cuts, which keep their own numbers. On any other strain the others count
 * as from seed too, unless the grower marked them as a cut (T216), since a clone there can be a
 * keeper of a hunt from before the app (e.g. only #3 and #7 were entered), and a tossed plant's
 * number must not be used again.
 */
export function phenoNumbering(
  origin: Origin | null,
  phenos: { id: string; number: number; isCut: boolean }[],
  sown: ReadonlySet<string>,
): PhenoNumbering {
  const fromSeed = phenos.filter((p) =>
    origin === "clone" ? sown.has(p.id) : !isMarkedCut(p, sown.has(p.id)),
  );
  const lastSeed = Math.max(0, ...fromSeed.map((p) => p.number));
  return {
    lastSeed,
    taken: phenos
      .map((p) => p.number)
      .filter((n) => n > lastSeed)
      .sort((a, b) => a - b),
  };
}

/**
 * The numbers for `count` seeds: the first free ones after the last from seed. A number the strain
 * has is never used again, whether or not it has a batch. Or an error message.
 */
export function popNumbers({ lastSeed, taken }: PhenoNumbering, count: number): number[] | string {
  const checked = phenoRange(1, count);
  if (typeof checked === "string") return checked;
  const has = new Set(taken);
  const numbers: number[] = [];
  for (let n = lastSeed + 1; n <= MAX_PHENO_NUMBER && numbers.length < count; n++) {
    if (!has.has(n)) numbers.push(n);
  }
  if (numbers.length < count) {
    return `${lastSeed > 0 ? `Pops go on after this strain's last pheno from seed, #${lastSeed}, and numbers` : "Pheno numbers"} go up to #${MAX_PHENO_NUMBER}, so there's room for ${numbers.length} more.`;
  }
  return numbers;
}

/** The strain's next new number, or undefined if there's none left. */
export function nextPhenoNumber(numbering: PhenoNumbering): number | undefined {
  const next = popNumbers(numbering, 1);
  return typeof next === "string" ? undefined : next[0];
}

/** A range of the next new numbers, e.g. "13 to 22", with none the strain already has. */
export function exampleRange(numbering: PhenoNumbering): string {
  const free = popNumbers(numbering, 10);
  if (typeof free === "string") return "13 to 22";
  // The longest one, so a cut's #2 gives "3 to 11", not "1".
  let [best, start] = [[0, 0], 0];
  free.forEach((n, i) => {
    if (i > 0 && n !== free[i - 1] + 1) start = i;
    if (i - start > best[1] - best[0]) best = [start, i];
  });
  return `${free[best[0]]} to ${free[best[1]]}`;
}

/** What the form says before saving, with the numbers it skips, so a gap doesn't look like a bug. */
export function popPreview(numbers: number[], { taken }: PhenoNumbering): string {
  const makes =
    numbers.length === 1
      ? `Makes pheno ${numberList(numbers)}, with a batch of 1 plant.`
      : `Makes phenos ${numberList(numbers)}, each with a batch of 1 plant.`;
  const skipped = taken.filter((n) => n < Math.max(...numbers));
  if (skipped.length === 0) return makes;
  return `${makes} ${numberList(skipped)} ${skipped.length === 1 ? "is" : "are"} already taken.`;
}

/** What it says after saving. */
export function popAdded(numbers: number[]): string {
  return `Added ${numbers.length === 1 ? "pheno" : "phenos"} ${numberList(numbers)}.`;
}

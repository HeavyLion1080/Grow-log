import { dayIn } from "./event-time";

// Shared by the form (browser) and the server action. No server-only imports.

/** When one batch of a seed pop was sown. */
export type PopStart = {
  batchId: string;
  strainId: string;
  phenoNumber: number;
  occurredAt: Date;
  isEstimated: boolean;
};

type Start = Pick<PopStart, "occurredAt" | "isEstimated">;

/**
 * True if another batch from the same seed pop gets the same new sown date as the picked one.
 * Guesses always go along. An exact date only does if the picked one is exact too and on the same
 * day. Any other exact date was set on purpose, e.g. for a seed popped later.
 */
export function goesAlong(picked: Start, other: Start, timeZone: string): boolean {
  if (other.isEstimated) return true;
  return (
    !picked.isEstimated &&
    dayIn(timeZone, picked.occurredAt) === dayIn(timeZone, other.occurredAt)
  );
}

/**
 * The first and last pheno number of a pop. Undefined if a batch was changed to another pheno and
 * the numbers no longer run on, since "#1 to #30" would then be wrong.
 */
export function phenoNumbers(
  pop: Pick<PopStart, "strainId" | "phenoNumber">[],
): { first: number; last: number } | undefined {
  const numbers = new Set(pop.map((s) => s.phenoNumber));
  const first = Math.min(...numbers);
  const last = Math.max(...numbers);
  const isOneStrain = pop.every((s) => s.strainId === pop[0].strainId);
  const runsOn = numbers.size === pop.length && last - first === pop.length - 1;
  return isOneStrain && runsOn ? { first, last } : undefined;
}

/**
 * What changing the sown date of a whole pop would do, for the form. `pop` is every batch of the
 * pop, with the picked one. Undefined if no other batch would go along.
 */
export function popFix(pop: PopStart[], pickedBatchId: string, timeZone: string) {
  const picked = pop.find((s) => s.batchId === pickedBatchId);
  if (!picked) return undefined;
  const others = pop.filter((s) => s !== picked);
  const along = others.filter((s) => goesAlong(picked, s, timeZone));
  if (along.length === 0) return undefined;

  const pickedDay = dayIn(timeZone, picked.occurredAt);
  return {
    /** How many batches change, with the picked one. */
    count: along.length + 1,
    total: pop.length,
    range: phenoNumbers(pop),
    /** Batches with an exact date of their own, which stay as they are. */
    staying: others.length - along.length,
    /** Batches that go along with a guess that's on another day than the picked one. */
    otherGuesses: along.filter((s) => dayIn(timeZone, s.occurredAt) !== pickedDay).length,
  };
}

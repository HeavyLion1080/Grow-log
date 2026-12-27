import { numberList, type PhenoNumbering, popNumbers } from "./pop-numbers";

// Moving a whole seed pop to the strain it really is (T62): which numbers its phenos get there, and
// what to say about it. Plain functions, so they're tested without a database.

/** A pheno's number now, and on the new strain. */
export type NewNumber = { from: number; to: number };

/**
 * The numbers the phenos get on the new strain, or an error message. They keep their own if all of
 * them come after its last one from seed and none is taken, since those are already on the plants'
 * tags. Otherwise they go on after it, like a new pop, lowest first.
 */
export function movedNumbers(numbers: number[], onNewStrain: PhenoNumbering): NewNumber[] | string {
  const own = numbers.toSorted((a, b) => a - b);
  const taken = new Set(onNewStrain.taken);
  if (own.every((n) => n > onNewStrain.lastSeed && !taken.has(n))) return own.map((n) => ({ from: n, to: n }));
  const free = popNumbers(onNewStrain, own.length);
  return typeof free === "string" ? free : own.map((from, i) => ({ from, to: free[i] }));
}

/** "#11 → #4". Every one is listed, since the tags on the plants have to be changed too. */
export const numberChange = ({ from, to }: NewNumber) => `#${from} → #${to}`;

/** What it says before saving. On one line, because a browser rewrites line breaks when the form sends it back. */
export function moveQuestion({ to, numbers, batchCount, archivedCount, nextOnOld, left }: {
  /** The new strain's name. */
  to: string;
  numbers: NewNumber[];
  batchCount: number;
  archivedCount: number;
  /** Where the old strain's pops go on then, if it has room. */
  nextOnOld: number | undefined;
  /** Batches of the pop that are on another pheno since, by name. */
  left: string[];
}): string {
  const one = numbers.length === 1;
  const isSame = numbers.every((n) => n.from === n.to);
  const text = [
    `${one ? "1 pheno" : `${numbers.length} phenos`} and ${one ? "its" : "their"} ${batchCount === 1 ? "batch" : `${batchCount} batches`} change to ${to}, clones and split batches too${archivedCount > 0 ? ` (${archivedCount} archived)` : ""}.`,
    isSame
      ? `${one ? "It keeps its number" : "They keep their numbers"}, ${numberList(numbers.map((n) => n.to))}.`
      : `${to} already has some of these numbers or later ones, so ${one ? "it gets a new one" : "they get new ones"}. Change the tags too: ${numbers.map(numberChange).join(", ")}.`,
  ];
  if (left.length > 0) {
    text.push(`${left.join(", ")} ${left.length === 1 ? "was" : "were"} changed to another pheno before, so ${left.length === 1 ? "it stays as it is" : "they stay as they are"}, and so do clones still on the old number.`);
  }
  if (nextOnOld !== undefined) text.push(`The old strain's next pop then starts at #${nextOnOld}.`);
  return text.join(" ");
}

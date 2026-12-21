import { phenoRange } from "../strains/pheno-range";

// Which pheno numbers a seed pop gets (T92). Shared by the form (browser) and the server action.

/** One of the strain's phenos. Empty: no batch was ever saved on it, and it isn't a keeper. */
export type PopPheno = { number: number; isEmpty: boolean };

/** The empty phenos the pop takes, lowest first, and the new numbers it makes after the highest. */
export type PopNumbers = { reused: number[]; made: number[] };

/**
 * The numbers for `count` seeds: the strain's empty phenos first, lowest number first, if `useEmpty`,
 * then new ones after the highest number. Gaps stay empty, so a number that was never made isn't
 * made now. Returns an error message for a wrong count.
 */
export function popNumbers(phenos: PopPheno[], count: number, useEmpty: boolean): PopNumbers | string {
  const checked = phenoRange(1, count);
  if (typeof checked === "string") return checked;
  const empty = useEmpty ? emptyNumbers(phenos) : [];
  const reused = empty.slice(0, count);
  const highest = Math.max(0, ...phenos.map((p) => p.number));
  const made = count > reused.length ? phenoRange(highest + 1, count - reused.length) : [];
  return typeof made === "string" ? made : { reused, made };
}

/** The strain's empty phenos, lowest first. */
export function emptyNumbers(phenos: PopPheno[]): number[] {
  return phenos
    .filter((p) => p.isEmpty)
    .map((p) => p.number)
    .sort((a, b) => a - b);
}

/** e.g. "#1 to #10", "#3, #7 and #13" or "#1 to #3 and #7". */
export function numberList(numbers: number[]): string {
  const runs: string[] = [];
  const sorted = numbers.toSorted((a, b) => a - b);
  for (let i = 0; i < sorted.length; ) {
    let end = i;
    while (sorted[end + 1] === sorted[end] + 1) end++;
    runs.push(
      end === i
        ? `#${sorted[i]}`
        : end === i + 1
          ? `#${sorted[i]}, #${sorted[end]}`
          : `#${sorted[i]} to #${sorted[end]}`,
    );
    i = end + 1;
  }
  const parts = runs.join(", ").split(", ");
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

/** What the form says before saving. */
export function popPreview({ reused, made }: PopNumbers): string {
  const each = reused.length + made.length === 1 ? "with a batch of 1 plant" : "each with a batch of 1 plant";
  if (reused.length === 0) {
    return `Makes ${made.length === 1 ? "pheno" : "phenos"} ${numberList(made)}, ${each}.`;
  }
  const uses = `Uses ${numberList(reused)}, which ${reused.length === 1 ? "has" : "have"} no batch yet`;
  return made.length === 0
    ? `${uses}, ${each}.`
    : `${uses}, and makes ${numberList(made)}, ${each}.`;
}

/** What it says after saving. */
export function popAdded({ reused, made }: PopNumbers): string {
  const added = `added ${made.length === 1 ? "pheno" : "phenos"} ${numberList(made)}`;
  if (reused.length === 0) return `A${added.slice(1)}.`;
  const used = `Used ${numberList(reused)}, which had no batch yet`;
  return made.length === 0 ? `${used}.` : `${used}, and ${added}.`;
}

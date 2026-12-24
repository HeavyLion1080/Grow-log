import { numberList } from "./pheno-range";

// Which phenos can be removed (T159): only a number no batch was ever saved on, since a number
// stands for one plant and is never reused (T92). Shared by the page and the server action, so
// they can't disagree. No server-only imports.

/** How `editText` starts when an edit gave a batch another pheno. */
export const PHENO_EDIT_START = "Pheno changed from ";

/**
 * True if an edit may have taken a batch off a pheno with this number. That leaves no batch on it,
 * only a text like "Pheno changed from Gelato #4 to Gelato #5." The name in it can't be trusted:
 * the strain may have been renamed since, and another one may have that name now. So any strain's
 * #4 counts. That can refuse a pheno that never had a batch, but never lets a used one go.
 */
export function mayHaveHadBatch(number: number, edits: string[]): boolean {
  return edits.some((notes) => {
    // The grower's reason is on the next line.
    const [line] = notes.split("\n");
    return line.startsWith(PHENO_EDIT_START) && line.includes(` #${number} to `);
  });
}

export type PhenoBlocker = "batch" | "keeper" | "edit";

/** Why a pheno can't be removed, or undefined if it can. */
export function phenoBlocker(
  pheno: { number: number; isKeeper: boolean; hasBatch: boolean },
  edits: string[],
): PhenoBlocker | undefined {
  if (pheno.hasBatch) return "batch";
  if (mayHaveHadBatch(pheno.number, edits)) return "edit";
  if (pheno.isKeeper) return "keeper";
  return undefined;
}

/** What the grower reads if any of the ticked phenos can't be removed. */
export function blockedError(blocked: { number: number; blocker: PhenoBlocker }[]): string {
  const of = (blocker: PhenoBlocker) =>
    blocked.filter((b) => b.blocker === blocker).map((b) => b.number);
  const [batch, edit, keeper] = [of("batch"), of("edit"), of("keeper")];
  const one = (numbers: number[], single: string, many: string) =>
    numbers.length === 1 ? single : many;
  return [
    batch.length > 0 &&
      `${numberList(batch)} ${one(batch, "has", "have")} a batch now or had one before, and a number is never used for another plant.`,
    edit.length > 0 && `${numberList(edit)} may have had a batch: one was edited from that number to another.`,
    keeper.length > 0 &&
      `${numberList(keeper)} ${one(keeper, "is a keeper", "are keepers")}. Untick ${one(keeper, "it", "them")} under Keepers first.`,
    "Nothing was removed.",
  ]
    .filter(Boolean)
    .join(" ");
}

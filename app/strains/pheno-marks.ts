// The ticks on a strain's phenos: keeper, and a cut from someone else (T216). Shared by the form
// (browser) and the server action. No server-only imports.

import { numberList } from "./pheno-range";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MarkChanges = { mark: string[]; unmark: string[] };

/**
 * The phenos whose box the grower changed, from the ids the form sends, or none. Only changed boxes
 * are sent, so a tick someone else changed on another pheno meanwhile is left alone.
 */
export function readMarkChanges(rawMark: string[], rawUnmark: string[]): MarkChanges | string {
  // Lowercase, so the same ID in other capitals counts as a duplicate.
  const mark = rawMark.map((id) => id.toLowerCase());
  const unmark = rawUnmark.map((id) => id.toLowerCase());
  const all = [...mark, ...unmark];
  if (!all.every((id) => UUID.test(id))) return "Unknown pheno.";
  if (new Set(all).size !== all.length) return "Each pheno can only be changed once.";
  return { mark, unmark };
}

/** What changed between the ticks the form opened with and the ticks it has now. */
export function markDiff(
  opened: { id: string; isTicked: boolean }[],
  ticked: ReadonlySet<string>,
): MarkChanges {
  return {
    mark: opened.filter((p) => !p.isTicked && ticked.has(p.id)).map((p) => p.id),
    unmark: opened.filter((p) => p.isTicked && !ticked.has(p.id)).map((p) => p.id),
  };
}

/** Why a pheno that was sown here can't be marked as a cut (T216). */
export function sownCutError(numbers: number[]): string {
  return `${numberList(numbers)} ${numbers.length === 1 ? "was" : "were"} sown here, so ${numbers.length === 1 ? "it came" : "they came"} from seed. Nothing was saved.`;
}

/**
 * What to ask before marking cuts if pops would go back to lower numbers, or undefined if they
 * don't. Marking a keeper of the grower's own hunt would bring its tossed plants' numbers back (T92).
 */
export function cutWarning(
  marked: number[],
  before: number | undefined,
  after: number | undefined,
): string | undefined {
  if (marked.length === 0 || after === undefined || (before !== undefined && after >= before)) {
    return undefined;
  }
  const instead = before === undefined ? "" : ` instead of #${before}`;
  return `The next seed pop would start at #${after}${instead}. Only do this if ${numberList(marked)} didn't come from your own seeds, also not from a hunt before this app, or a tossed plant's number could be used again. Save anyway?`;
}

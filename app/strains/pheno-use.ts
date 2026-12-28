import { numberList } from "./pheno-range";

// Which phenos can be removed (T159): only a number no plant ever had, since a number stands for one
// plant and is never reused (T92). One with a batch on it can't. One a batch was edited away from
// may be a typo or a real plant, and only the grower knows, so removing it asks first (T203).
// Shared by the page and the server action, so they can't disagree. No server-only imports.

/** How `editText` starts when an edit gave a batch another pheno. */
export const PHENO_EDIT_START = "Pheno changed from ";

/**
 * The edits that may have taken a batch off a pheno with this number, once each. That leaves no batch
 * on it, only a text like "Pheno changed from Gelato #4 to Gelato #5." The name in it can't be
 * trusted: the strain may have been renamed since, and another one may have that name now. So any
 * strain's #4 counts. That can ask about a pheno that never had a batch, but never skips a used one.
 */
export function editsAwayFrom(number: number, edits: string[]): { from: string; to: string }[] {
  const found = new Map<string, { from: string; to: string }>();
  for (const notes of edits) {
    // The grower's reason is on the next line.
    const [line] = notes.split("\n");
    const middle = ` #${number} to `;
    const at = line.indexOf(middle);
    if (!line.startsWith(PHENO_EDIT_START) || at < 0) continue;
    const from = line.slice(PHENO_EDIT_START.length, at + middle.length - " to ".length);
    const rest = line.slice(at + middle.length);
    // Up to the number the sentence ends on, since a name can have a "." or a number in it too.
    const to = /^.*? #\d+(?=\.|, along with "|, with its whole seed pop\.|, with every batch on it\.)/.exec(rest)?.[0] ?? rest;
    found.set(`${from} to ${to}`, { from, to });
  }
  return [...found.values()];
}

/** More edits than this aren't named in the question. */
const MAX_NAMED_EDITS = 3;

/**
 * What to ask before removing numbers that a batch was edited away from (T203), or undefined if
 * there are none. It ends with the strain as it's called now and every number that would go, since the
 * edits can name another strain. On one line, because a browser rewrites line breaks when the form sends it back.
 */
export function editQuestion(strain: string, numbers: number[], edits: string[]): string | undefined {
  const asked = numbers.filter((n) => editsAwayFrom(n, edits).length > 0).sort((a, b) => a - b);
  if (asked.length === 0) return undefined;
  // In a fixed order, or the same question could look like a new one when it's answered.
  // This strain's own come first, so they're named even if other strains have the number too.
  const isOwn = (m: { from: string }) => m.from.startsWith(`${strain} `);
  const moves = asked
    .flatMap((n) => editsAwayFrom(n, edits.toSorted()))
    .sort((a, b) => Number(isOwn(b)) - Number(isOwn(a)));
  const named = moves
    .slice(0, MAX_NAMED_EDITS)
    .map((m) => `A batch was saved on ${m.from} and then changed to ${m.to}.`);
  const more = moves.length - named.length;
  if (more > 0) named.push(`${more} more like that.`);
  const whole = numbers.length > 1 ? "any of " : "";
  return `${named.join(" ")} Was ${whole}${strain} ${numberList(numbers)} ever on a real plant or tag?`;
}

export type PhenoBlocker = "batch" | "keeper" | "candidate";

/** Why a pheno can't be removed, or undefined if it can. */
export function phenoBlocker(pheno: {
  isKeeper: boolean;
  isCandidate: boolean;
  hasBatch: boolean;
}): PhenoBlocker | undefined {
  if (pheno.hasBatch) return "batch";
  if (pheno.isKeeper) return "keeper";
  if (pheno.isCandidate) return "candidate";
  return undefined;
}

/** What the grower reads if any of the ticked phenos can't be removed. */
export function blockedError(blocked: { number: number; blocker: PhenoBlocker }[]): string {
  const of = (blocker: PhenoBlocker) =>
    blocked.filter((b) => b.blocker === blocker).map((b) => b.number);
  const [batch, keeper, candidate] = [of("batch"), of("keeper"), of("candidate")];
  const one = (numbers: number[], single: string, many: string) =>
    numbers.length === 1 ? single : many;
  return [
    batch.length > 0 &&
      `${numberList(batch)} ${one(batch, "has", "have")} a batch, maybe an archived one, and a number is never used for another plant.`,
    keeper.length > 0 &&
      `${numberList(keeper)} ${one(keeper, "is a keeper", "are keepers")}. Untick ${one(keeper, "it as a keeper", "them as keepers")} first.`,
    candidate.length > 0 &&
      `${numberList(candidate)} ${one(candidate, "is a candidate", "are candidates")}. Untick ${one(candidate, "it", "them")} first.`,
    "Nothing was removed.",
  ]
    .filter(Boolean)
    .join(" ");
}

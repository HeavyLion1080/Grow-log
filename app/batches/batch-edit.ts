import { flowerWarning } from "./flower-event";

// What editing a batch changes, worked out without the database. Shared by the form (browser) and
// the server action. No server-only imports.

/**
 * Everything the edit form can change, and whether the batch was split, as one text. The form sends
 * it as it was when it opened, so the server can tell if the batch was changed or split since.
 */
export function batchValues(b: {
  phenoId: string;
  label: string;
  startingPlantCount: number;
  isMother: boolean;
  isSplit: boolean;
}): string {
  return JSON.stringify([b.phenoId, b.label, b.startingPlantCount, b.isMother, b.isSplit]);
}

/** A batch and the batch it was split from, if any. */
export type FamilyBatch = {
  id: string;
  originalId?: string;
  label: string;
  startingPlantCount: number;
};

export type CountChange = { id: string; label: string; from: number; to: number };

/**
 * The batches this one was split from, up to the first, with their new starting counts after this
 * one's changed by `difference`. They change by the same number, so the batches a split made still
 * add up to what the original had left.
 */
export function originalCounts(
  family: FamilyBatch[],
  batchId: string,
  difference: number,
): CountChange[] {
  if (difference === 0) return [];
  const byId = new Map(family.map((b) => [b.id, b]));
  const changes: CountChange[] = [];
  let original = byId.get(byId.get(batchId)?.originalId ?? "");
  while (original) {
    const { id, label, startingPlantCount: from, originalId } = original;
    changes.push({ id, label, from, to: from + difference });
    original = byId.get(originalId ?? "");
  }
  return changes;
}

type NamedPheno = { strainId: string; strain: string; breeder: string; number: number };

/** Names of the old and new pheno. Two strains with the same name also get their breeder. */
export function phenoNames(from: NamedPheno, to: NamedPheno): { from: string; to: string } {
  const needsBreeder = from.strainId !== to.strainId && from.strain === to.strain;
  const name = (p: NamedPheno) =>
    `${p.strain}${needsBreeder ? ` (${p.breeder})` : ""} #${p.number}`;
  return { from: name(from), to: name(to) };
}

type Change<T> = { from: T; to: T };

/** How a pheno change ends if the whole seed pop went to another strain (T62). Read back, so never reword it. */
export const WITH_WHOLE_POP = ", with its whole seed pop.";

/**
 * What an "edited" event says: a sentence per change, then the grower's reason on its own line.
 * Empty if nothing changed. `along` is the label of the batch that was edited, if this one only
 * changed along with it. `isWholePop` if its whole seed pop changed strain (T62).
 */
export function editText(
  changes: {
    pheno?: Change<string>;
    label?: Change<string>;
    count?: Change<number>;
    isMother?: boolean;
  },
  { along, reason, isWholePop }: { along?: string; reason?: string | null; isWholePop?: boolean } = {},
): string {
  const { pheno, label, count, isMother } = changes;
  const end = isWholePop ? WITH_WHOLE_POP : along === undefined ? "." : `, along with "${along}".`;
  const sentences: string[] = [];
  if (pheno) sentences.push(`Pheno changed from ${pheno.from} to ${pheno.to}${end}`);
  if (label) sentences.push(`Label changed from "${label.from}" to "${label.to}"${end}`);
  if (count) sentences.push(`Starting plants changed from ${count.from} to ${count.to}${end}`);
  if (isMother !== undefined) {
    sentences.push(isMother ? "Marked as a mother." : "No longer marked as a mother.");
  }
  if (sentences.length === 0) return "";
  return [sentences.join(" "), ...(reason ? [reason] : [])].join("\n");
}

/**
 * What to ask before an edit that changes more than the batch's own details, or undefined if it
 * doesn't. One text for everything, so there's only one thing to accept. It names every batch that
 * changes along, so it's a new question if those change. On one line, because a browser rewrites
 * line breaks when the form sends it back.
 */
export function editWarning({
  pheno,
  alsoChanged,
  flower,
  counts,
}: {
  /** The new pheno's name, if it changes. */
  pheno?: string;
  /** Labels of the other batches from the same split, which get it too. */
  alsoChanged: string[];
  /** Batches with a flower event that becomes the other kind. */
  flower: { isAutoflower: boolean; count: number; archived: number; split: number };
  counts: CountChange[];
}): string | undefined {
  const text: string[] = [];
  if (pheno && alsoChanged.length > 0) {
    text.push(
      `Batches from the same split are the same plants, so ${listed(alsoChanged)} will change to ${pheno} too.`,
    );
  }
  if (flower.count > 0) text.push(flowerWarning(flower.isAutoflower, flower));
  if (counts.length > 0) {
    const changes = counts.map((c) => `"${c.label}" from ${c.from} to ${c.to}`).join(" and ");
    text.push(
      `So the split still adds up, the starting plants also change on ${changes}.`,
    );
  }
  return text.length > 0 ? text.join(" ") : undefined;
}

/** Labels in quotes, e.g. "A", "B" and "C". */
function listed(labels: string[]): string {
  const quoted = labels.map((label) => `"${label}"`);
  return [quoted.slice(0, -1).join(", "), ...quoted.slice(-1)].filter(Boolean).join(" and ");
}

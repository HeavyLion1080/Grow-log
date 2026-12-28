import { and, eq, inArray } from "drizzle-orm";
import { batches, events } from "@/db/schema";
import { findSplit, readActiveEvents, type Transaction } from "./saved-events";

// Server-side only. The checks on which mother clones were cut from (T63), in the save's transaction.

/**
 * Why these clones can't have been cut from that batch, or undefined if they can. Also goes up from it,
 * to what it was cut or split from, so two batches are never each other's mother. `ownIds` are the
 * clones' own batches. Lock the strain first, and the mother along with the batches that are changed.
 */
export async function motherError(
  tx: Transaction,
  { motherId, phenoId, ownIds }: { motherId: string; phenoId: string; ownIds: string[] },
): Promise<string | undefined> {
  // A mother can't be removed or its split undone (undoSplit) while this is saved.
  const [mother] = await tx
    .select({ phenoId: batches.phenoId })
    .from(batches)
    .where(eq(batches.id, motherId))
    .for("key share");
  if (!mother) return "The batch you picked under Cut from doesn't exist.";
  if (mother.phenoId !== phenoId) return "The batch you picked under Cut from is another pheno, and clones are the same plant.";
  const seen = new Set<string>();
  for (let id: string | null = motherId; id && !seen.has(id); ) {
    if (ownIds.includes(id)) return "A batch can't be cut from itself, or from its own clones.";
    seen.add(id);
    const [row] = await tx
      .select({ motherBatchId: batches.motherBatchId, splitEventId: batches.splitEventId })
      .from(batches)
      .where(eq(batches.id, id));
    if (!row?.splitEventId) {
      id = row?.motherBatchId ?? null;
      continue;
    }
    const [split] = await tx.select({ batchId: events.batchId }).from(events).where(eq(events.id, row.splitEventId));
    const active = await readActiveEvents(tx, split.batchId);
    if (!(await findSplit(tx, active, row.splitEventId))) {
      return "The split that made the batch you picked under Cut from was undone. Pick another one.";
    }
    id = split.batchId;
  }
  return undefined;
}

/** The labels of batches of the same pheno that say they were cut from one of these. */
export async function clonesOf(tx: Transaction, motherIds: string[], phenoId: string) {
  return tx
    .select({ id: batches.id, label: batches.label })
    .from(batches)
    .where(and(inArray(batches.motherBatchId, motherIds), eq(batches.phenoId, phenoId)));
}

/** The label and pheno of the batch clones were cut from. */
export async function readMother(tx: Transaction, motherId: string | null) {
  if (!motherId) return undefined;
  const [mother] = await tx
    .select({ label: batches.label, phenoId: batches.phenoId })
    .from(batches)
    .where(eq(batches.id, motherId));
  return mother;
}

import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import type { Decision } from "@/db/pheno-decisions";
import { DEFAULT_USER_ID, phenoDecisions, phenoDecisionVoids, phenos } from "@/db/schema";
import type { Transaction } from "../batches/saved-events";
import type { Decided } from "./pheno-status";

// Server-side only.

/** What was decided on each pheno (T72), for phenoStatus, without what was taken back (T256). One that was never decided on isn't there. */
export async function loadDecisions(from: Transaction | typeof db = db, phenoIds?: string[]): Promise<Map<string, Decided>> {
  const rows = await from
    .select({ phenoId: phenoDecisions.phenoId, decision: phenoDecisions.decision, wasKeeper: phenoDecisions.wasKeeper })
    .from(phenoDecisions)
    .leftJoin(phenoDecisionVoids, eq(phenoDecisionVoids.decisionId, phenoDecisions.id))
    .where(and(isNull(phenoDecisionVoids.decisionId), phenoIds && inArray(phenoDecisions.phenoId, phenoIds)))
    .orderBy(asc(phenoDecisions.createdAt));
  const decided = new Map<string, Decided>();
  for (const { phenoId, decision, wasKeeper } of rows) {
    decided.set(phenoId, {
      latest: decision,
      wasKeeper: wasKeeper || decision === "keeper" || decided.get(phenoId)?.wasKeeper === true,
    });
  }
  return decided;
}

/** Saves a decision on each of these phenos, and their keeper tick with it. Lock them first. */
export async function saveDecisions(
  tx: Transaction,
  made: { phenoId: string; decision: Decision; reason: string | null; notes: string | null }[],
) {
  if (made.length === 0) return;
  const all = made.map((m) => m.phenoId);
  const kept = await tx
    .select({ id: phenos.id })
    .from(phenos)
    .where(and(inArray(phenos.id, all), eq(phenos.isKeeper, true)));
  const keepers = new Set(kept.map((p) => p.id));
  for (const isKeeper of [true, false]) {
    const ids = made.filter((m) => (m.decision === "keeper") === isKeeper).map((m) => m.phenoId);
    if (ids.length > 0) await tx.update(phenos).set({ isKeeper }).where(inArray(phenos.id, ids));
  }
  await tx.insert(phenoDecisions).values(
    made.map((m) => ({
      ...m,
      id: crypto.randomUUID(),
      wasKeeper: keepers.has(m.phenoId),
      userId: DEFAULT_USER_ID,
      // The real clock, not now(), which is from before any wait for the locks.
      createdAt: sql`clock_timestamp()`,
    })),
  );
}

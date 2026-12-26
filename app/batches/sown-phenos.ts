import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { batches, events, phenos } from "@/db/schema";
import type { Transaction } from "./saved-events";

/**
 * The phenos with a batch that was sown (T206), of one strain or all. On the server only. Voided
 * `sown` events count too: a start can only get another date, which voids it and logs it again.
 */
export async function loadSownPhenos(
  on: Transaction | typeof db = db,
  strainId?: string,
): Promise<Set<string>> {
  const rows = await on
    .selectDistinct({ phenoId: batches.phenoId })
    .from(events)
    .innerJoin(batches, eq(events.batchId, batches.id))
    .innerJoin(phenos, eq(batches.phenoId, phenos.id))
    .where(and(eq(events.type, "sown"), strainId ? eq(phenos.strainId, strainId) : undefined));
  return new Set(rows.map((r) => r.phenoId));
}

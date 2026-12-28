import { and, eq, notExists } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { batches, events, phenos } from "@/db/schema";
import type { Transaction } from "./saved-events";

/**
 * The phenos with a batch that was sown (T206), of one strain or all. On the server only. A voided
 * `sown` doesn't count: it was logged again on another date, or was really a clone (T222).
 */
export async function loadSownPhenos(
  on: Transaction | typeof db = db,
  strainId?: string,
): Promise<Set<string>> {
  const voids = alias(events, "voids");
  const rows = await on
    .selectDistinct({ phenoId: batches.phenoId })
    .from(events)
    .innerJoin(batches, eq(events.batchId, batches.id))
    .innerJoin(phenos, eq(batches.phenoId, phenos.id))
    .where(
      and(
        eq(events.type, "sown"),
        notExists(on.select({ id: voids.id }).from(voids).where(eq(voids.voidsEventId, events.id))),
        strainId ? eq(phenos.strainId, strainId) : undefined,
      ),
    );
  return new Set(rows.map((r) => r.phenoId));
}

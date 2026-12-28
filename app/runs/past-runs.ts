import { eq } from "drizzle-orm";
import type { Transaction } from "@/app/batches/saved-events";
import { batchPastRuns } from "@/db/schema";

/** The runs a batch was in before stay with the batches it's split into (T258). */
export async function copyPastRuns(tx: Transaction, fromBatchId: string, toBatchIds: string[]) {
  const rows = await tx.select().from(batchPastRuns).where(eq(batchPastRuns.batchId, fromBatchId));
  if (rows.length === 0) return;
  await tx.insert(batchPastRuns).values(toBatchIds.flatMap((batchId) => rows.map(({ runId, joinedAt, leftAt }) => ({ batchId, runId, joinedAt, leftAt }))));
}

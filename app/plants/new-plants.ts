import { sql } from "drizzle-orm";
import type { Transaction } from "@/app/batches/saved-events";

/** Gives each batch this many new plants, with the next codes in a row. Server-side only. */
export async function addPlants(tx: Transaction, list: { batchId: string; count: number }[]) {
  const wanted = list.filter((l) => l.count > 0);
  if (wanted.length === 0) return;
  await tx.execute(sql`
    INSERT INTO plants (batch_id)
    SELECT want.batch_id::uuid FROM jsonb_to_recordset(${JSON.stringify(wanted.map((l, at) => ({ batch_id: l.batchId, wanted: l.count, at })))}::jsonb)
      AS want(batch_id text, wanted int, at int), generate_series(1, want.wanted) AS n
    ORDER BY want.at, n`);
}

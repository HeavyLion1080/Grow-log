import { sql } from "drizzle-orm";
import { batches, DEFAULT_USER_ID, events } from "@/db/schema";
import { addPlants } from "@/app/plants/new-plants";
import type { ExistingEvent } from "./existing-steps";
import type { Transaction } from "./saved-events";

// Server-side only. Saves new batches with their first events (worked out in first-events.ts). Shared
// by the forms' server actions (createBatch, popSeeds) and the Import page (app/import), so both save
// the same thing. Not a "use server" file: nothing here may
// be called from the browser. Types only from saved-events, so this never loads db/index.ts.

/** How many rows one insert takes, well under Postgres' limit on values. */
const CHUNK = 1000;

/**
 * Saves each batch's first events, in the order given. Every batch's first one goes in together,
 * then every second one, and so on, so a whole grow takes a few inserts (T75).
 */
export async function insertFirstEvents(
  tx: Transaction,
  starts: { batchId: string; zoneId: string; first: ExistingEvent[] }[],
) {
  // Events sort by occurredAt, then createdAt. The column default, now(), is the same
  // for a whole transaction, so use the real clock and insert a batch's events one at a time.
  const most = Math.max(0, ...starts.map((s) => s.first.length));
  for (let i = 0; i < most; i++) {
    const rows = starts.flatMap(({ batchId, zoneId, first }) => {
      if (i >= first.length) return [];
      const { type, occurredAt, isEstimated, notes } = first[i];
      return [
        {
          id: crypto.randomUUID(),
          type,
          occurredAt,
          isEstimated,
          batchId,
          userId: DEFAULT_USER_ID,
          // Only moves have a zone, so fixing one can't leave the wrong zone on another event.
          zoneId: type === "moved" ? zoneId : null,
          notes,
          createdAt: sql`clock_timestamp()`,
        },
      ];
    });
    for (let at = 0; at < rows.length; at += CHUNK) {
      await tx.insert(events).values(rows.slice(at, at + CHUNK));
    }
  }
}

export type NewBatch = {
  id: string;
  phenoId: string;
  label: string;
  startingPlantCount: number;
  isMother?: boolean;
  /** The batch it was cut from (T63). */
  motherBatchId?: string | null;
  /** Set on every batch from one "Pop seeds", so their sown date can be fixed in one go (T40). */
  seedPopId?: string;
};

/** Saves batches, each with its own zone and first events, e.g. a whole entry sheet (T75). */
export async function insertBatchList(
  tx: Transaction,
  list: { batch: NewBatch; zoneId: string; first: ExistingEvent[] }[],
) {
  for (let at = 0; at < list.length; at += CHUNK) {
    await tx.insert(batches).values(list.slice(at, at + CHUNK).map((b) => b.batch));
  }
  // Every plant gets an ID of its own (T320).
  await addPlants(tx, list.map(({ batch }) => ({ batchId: batch.id, count: batch.startingPlantCount })));
  await insertFirstEvents(
    tx,
    list.map(({ batch, zoneId, first }) => ({ batchId: batch.id, zoneId, first })),
  );
}

/** Saves batches that start in the same zone with the same first events. */
export async function insertBatches(
  tx: Transaction,
  newBatches: NewBatch[],
  zoneId: string,
  first: ExistingEvent[],
) {
  await insertBatchList(
    tx,
    newBatches.map((batch) => ({ batch, zoneId, first })),
  );
}

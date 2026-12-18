import { sql } from "drizzle-orm";
import { batches, DEFAULT_USER_ID, events } from "@/db/schema";
import type { ExistingEvent } from "./existing-steps";
import type { Transaction } from "./saved-events";

// Server-side only. Saves new batches with their first events (worked out in first-events.ts). Shared
// by the forms' server actions (createBatch, popSeeds) and the one-time import
// (scripts/import-grow.mts), so both save the same thing. Not a "use server" file: nothing here may
// be called from the browser. Types only from saved-events, so this never loads db/index.ts.

/** Saves the same first events on each of the new batches, in the order given. */
export async function insertFirstEvents(
  tx: Transaction,
  batchIds: string[],
  zoneId: string,
  first: ExistingEvent[],
) {
  // Events sort by occurredAt, then createdAt. The column default, now(), is the same
  // for a whole transaction, so use the real clock and insert one type at a time.
  for (const { type, occurredAt, isEstimated, notes } of first) {
    await tx.insert(events).values(
      batchIds.map((batchId) => ({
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
      })),
    );
  }
}

export type NewBatch = {
  id: string;
  phenoId: string;
  label: string;
  startingPlantCount: number;
  isMother?: boolean;
  /** Set on every batch from one "Pop seeds", so their sown date can be fixed in one go (T40). */
  seedPopId?: string;
};

/** Saves batches that start in the same zone with the same first events. */
export async function insertBatches(
  tx: Transaction,
  newBatches: NewBatch[],
  zoneId: string,
  first: ExistingEvent[],
) {
  await tx.insert(batches).values(newBatches);
  await insertFirstEvents(
    tx,
    newBatches.map((b) => b.id),
    zoneId,
    first,
  );
}

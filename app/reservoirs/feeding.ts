import { and, inArray, isNull } from "drizzle-orm";
import type { Transaction } from "@/app/batches/saved-events";
import { DEFAULT_USER_ID, reservoirs, tableReservoirs } from "@/db/schema";
import { feedingNow } from "./reservoirs";

// What fed each table (T20), read and changed inside a save. Server-side only, not actions.

export const feedingRows = (tx: Transaction, tableIds?: string[]) =>
  tx
    .select({
      id: tableReservoirs.id,
      tableId: tableReservoirs.tableId,
      reservoirId: tableReservoirs.reservoirId,
      fromDay: tableReservoirs.fromDay,
    })
    .from(tableReservoirs)
    .where(and(isNull(tableReservoirs.removedAt), tableIds && inArray(tableReservoirs.tableId, tableIds)));

export async function hideFeeding(tx: Transaction, ids: string[]) {
  if (ids.length === 0) return;
  await tx
    .update(tableReservoirs)
    .set({ removedAt: new Date(), removedBy: DEFAULT_USER_ID })
    .where(inArray(tableReservoirs.id, ids));
}

/** From a day on, nothing feeds these tables, e.g. once they're carried to another room (T66). They're locked already. */
export async function endFeeding(tx: Transaction, tableIds: string[], fromDay: string) {
  const rows = await feedingRows(tx, tableIds);
  await hideFeeding(tx, rows.filter((r) => r.fromDay >= fromDay).map((r) => r.id));
  const fed = [...feedingNow(rows.filter((r) => r.fromDay < fromDay)).values()].filter((r) => r.reservoirId);
  if (fed.length === 0) return;
  await tx.insert(tableReservoirs).values(fed.map((r) => ({ tableId: r.tableId, reservoirId: null, fromDay, userId: DEFAULT_USER_ID })));
}

/** The hidden reservoirs that still feed some tables, by name. */
export async function hiddenReservoirsOf(tx: Transaction, tableIds: string[]): Promise<string[]> {
  if (tableIds.length === 0) return [];
  const ids = [...feedingNow(await feedingRows(tx, tableIds)).values()].flatMap((r) => r.reservoirId ?? []);
  if (ids.length === 0) return [];
  const used = await tx.select().from(reservoirs).where(inArray(reservoirs.id, ids));
  return used.filter((r) => r.hiddenAt).map((r) => r.name);
}

import type { RoomType } from "@/db/room-types";
import { rooms, tables, zones } from "@/db/schema";
import type { Transaction } from "@/app/batches/saved-events";
import { type Grid, zoneLabels } from "./zone-labels";

// Server-side only. Saves new rooms and tables with their zones, shared by the forms' server actions
// and the one-time import (scripts/import-grow.mts). Not a "use server" file: nothing here may be
// called from the browser. Types only from saved-events, so this never loads db/index.ts.

/** A table that's been checked, e.g. with readGrid in zone-labels.ts. */
export type NewTable = { name: string; grid: Grid };

/** Saves a table and its zones, labeled from its rows and columns. Returns the zones it made. */
export async function insertTable(tx: Transaction, roomId: string, { name, grid }: NewTable) {
  const tableId = crypto.randomUUID();
  await tx.insert(tables).values({ id: tableId, roomId, name });
  const made = zoneLabels(grid)
    .flat()
    .map((label) => ({ id: crypto.randomUUID(), tableId, label }));
  await tx.insert(zones).values(made);
  return { tableId, zones: made };
}

/** Saves a room with its first table, since a room always has at least one. Add the rest with insertTable. */
export async function insertRoom(
  tx: Transaction,
  room: { id: string; name: string; type: RoomType },
  firstTable: NewTable,
) {
  await tx.insert(rooms).values(room);
  return insertTable(tx, room.id, firstTable);
}

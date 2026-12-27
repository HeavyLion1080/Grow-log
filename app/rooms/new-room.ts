import { eq, sql } from "drizzle-orm";
import type { RoomType } from "@/db/room-types";
import { rooms, tables, zones } from "@/db/schema";
import type { Transaction } from "@/app/batches/saved-events";
import { roomClash, tableNameKey } from "./new-tables";
import { type Grid, zoneLabels } from "./zone-labels";

// Server-side only. Saves new rooms and tables with their zones, shared by the forms' server actions
// and the Import page (app/import). Not a "use server" file: nothing here may be
// called from the browser. Types only from saved-events, so this never loads db/index.ts.

/** A table that's been checked, e.g. with readGrid in zone-labels.ts. */
export type NewTable = { name: string; grid: Grid };

/**
 * Saves a table and its zones, labeled from its rows and columns. Returns the zones it made.
 * Its created_at is the clock time, not the transaction's start like now(), so tables saved
 * together keep the order they were saved in.
 */
export async function insertTable(tx: Transaction, roomId: string, { name, grid }: NewTable) {
  const tableId = crypto.randomUUID();
  await tx.insert(tables).values({ id: tableId, roomId, name, createdAt: sql`clock_timestamp()` });
  const made = zoneLabels(grid)
    .flat()
    .map((label) => ({ id: crypto.randomUUID(), tableId, label }));
  await tx.insert(zones).values(made);
  return { tableId, zones: made };
}

/**
 * Saves a room with its first table, since a room always has at least one. Add the rest with
 * insertTable. Rooms saved together keep their order too, like tables.
 */
export async function insertRoom(
  tx: Transaction,
  room: { id: string; name: string; type: RoomType },
  firstTable: NewTable,
) {
  await tx.insert(rooms).values({ ...room, createdAt: sql`clock_timestamp()` });
  return insertTable(tx, room.id, firstTable);
}

/**
 * Adds tables to a room that exists, all or nothing with the transaction. Locks the room first,
 * so two saves can't both add the same name, and it can't be removed halfway. Returns an error
 * if the room is gone or already has one of the names, before saving anything.
 */
export async function addTablesToRoom(
  tx: Transaction,
  roomId: string,
  newTables: NewTable[],
): Promise<{ error?: string }> {
  const [room] = await tx.select({ id: rooms.id }).from(rooms).where(eq(rooms.id, roomId)).for("update");
  if (!room) return { error: "That room doesn't exist." };
  const roomTables = await tx.select({ name: tables.name, hiddenAt: tables.hiddenAt }).from(tables).where(eq(tables.roomId, roomId));
  const clash = roomClash(
    newTables.map((t) => t.name),
    roomTables.map((t) => t.name),
  );
  if (clash) {
    const added = new Set(newTables.map((t) => tableNameKey(t.name)));
    const hidden = roomTables.filter((t) => t.hiddenAt && added.has(tableNameKey(t.name)));
    return { error: hidden.length > 0 ? `${clash} ${hidden.map((t) => `"${t.name}"`).join(", ")} is hidden: you can bring it back instead.` : clash };
  }
  for (const table of newTables) await insertTable(tx, roomId, table);
  return {};
}

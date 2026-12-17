"use server";

import { refresh } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { ROOM_TYPES, rooms, tables, zones, type RoomType } from "@/db/schema";
import { roomValues, tableValues } from "./room-values";
import { addedLabels, type Grid, gridOf, readBiggerGrid, readGrid, zoneLabels } from "./zone-labels";

export type RoomState = { error?: string; ok?: boolean };

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Adds a room with its first table and that table's zones, all or nothing. */
export async function createRoom(formData: FormData): Promise<RoomState> {
  // TODO: check the logged-in user once logins exist.
  const name = String(formData.get("name") ?? "").trim();
  const type = String(formData.get("type") ?? "");

  if (!name) return { error: "Room name is required." };
  if (!ROOM_TYPES.includes(type as RoomType)) {
    return { error: "Pick a room type: clone, veg, or flower." };
  }
  const table = readTable(formData);
  if (table.error !== undefined) return { error: table.error };

  try {
    await db.transaction(async (tx) => {
      const roomId = crypto.randomUUID();
      await tx.insert(rooms).values({ id: roomId, name, type: type as RoomType });
      await insertTable(tx, roomId, table);
    });
  } catch (err) {
    if (isUniqueViolation(err, "rooms_name_unique")) {
      return { error: `A room named "${name}" already exists.` };
    }
    // Returned instead of thrown so the form keeps what was typed.
    console.error("createRoom failed", err);
    return { error: "Couldn't add the room. Nothing was saved. Please try again." };
  }

  refresh();
  return { ok: true };
}

/** Adds a table and its zones to a room, all or nothing. */
export async function createTable(formData: FormData): Promise<RoomState> {
  // TODO: check the logged-in user once logins exist.
  const roomId = String(formData.get("roomId") ?? "");
  if (!roomId) return { error: "Pick a room." };
  const table = readTable(formData);
  if (table.error !== undefined) return { error: table.error };

  let result: RoomState;
  try {
    result = await db.transaction(async (tx): Promise<RoomState> => {
      const [room] = await tx.select({ id: rooms.id }).from(rooms).where(eq(rooms.id, roomId));
      if (!room) return { error: "That room doesn't exist." };
      await insertTable(tx, roomId, table);
      return { ok: true };
    });
  } catch (err) {
    if (isUniqueViolation(err, "tables_room_id_name_unique")) {
      return { error: `This room already has a table named "${table.name}".` };
    }
    // Returned instead of thrown so the form keeps what was typed.
    console.error("createTable failed", err);
    return { error: "Couldn't add the table. Nothing was saved. Please try again." };
  }

  if (result.ok) refresh();
  return result;
}

/**
 * Changes a room's name and type. Refused if the room changed since the form opened. Every page
 * builds zone names when it loads, so the new name shows everywhere, also on old moves.
 */
export async function updateRoom(formData: FormData): Promise<RoomState> {
  // TODO: check the logged-in user once logins exist.
  const roomId = String(formData.get("roomId") ?? "");
  const opened = String(formData.get("opened") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const type = String(formData.get("type") ?? "");

  if (!UUID.test(roomId)) return { error: "That room doesn't exist." };
  if (!name) return { error: "Room name is required." };
  if (!ROOM_TYPES.includes(type as RoomType)) {
    return { error: "Pick a room type: clone, veg, or flower." };
  }

  let result: RoomState;
  try {
    result = await db.transaction(async (tx): Promise<RoomState> => {
      const [room] = await tx
        .select({ name: rooms.name, type: rooms.type })
        .from(rooms)
        .where(eq(rooms.id, roomId))
        .for("update");
      if (!room) return { error: "That room doesn't exist." };
      if (roomValues(room) !== opened) return { error: CHANGED_SINCE("room") };
      if (room.name === name && room.type === type) return { error: "Nothing changed." };
      await tx
        .update(rooms)
        .set({ name, type: type as RoomType })
        .where(eq(rooms.id, roomId));
      return { ok: true };
    });
  } catch (err) {
    if (isUniqueViolation(err, "rooms_name_unique")) {
      return { error: `A room named "${name}" already exists.` };
    }
    console.error("updateRoom failed", err);
    return { error: "Couldn't save the room. Nothing was changed. Please try again." };
  }

  if (result.ok) refresh();
  return result;
}

/**
 * Changes a table's name and adds zones to it, all or nothing. A table can only grow: zones are
 * never deleted, since batches may have been moved to them. A table whose zones aren't a grid from
 * A1 (hand-typed before T13) can only be renamed. Refused if the table changed since the form opened.
 */
export async function updateTable(formData: FormData): Promise<RoomState> {
  // TODO: check the logged-in user once logins exist.
  const tableId = String(formData.get("tableId") ?? "");
  const opened = String(formData.get("opened") ?? "");
  const name = String(formData.get("tableName") ?? "").trim();
  const rows = formData.get("rows");
  const columns = formData.get("columns");

  if (!UUID.test(tableId)) return { error: "That table doesn't exist." };
  if (!name) return { error: "Table name is required." };

  let result: RoomState;
  try {
    result = await db.transaction(async (tx): Promise<RoomState> => {
      const [table] = await tx
        .select({ name: tables.name })
        .from(tables)
        .where(eq(tables.id, tableId))
        .for("update");
      if (!table) return { error: "That table doesn't exist." };
      // Zones are only ever added with their table locked, so these can't change under us.
      const tableZones = await tx
        .select({ label: zones.label })
        .from(zones)
        .where(eq(zones.tableId, tableId));
      if (tableValues({ name: table.name, zones: tableZones }) !== opened) {
        return { error: CHANGED_SINCE("table") };
      }

      let added: string[] = [];
      if (rows !== null || columns !== null) {
        const current = gridOf(tableZones.map((z) => z.label));
        if (!current) return { error: "This table's zones can't be changed, only its name." };
        const { grid, error } = readBiggerGrid(String(rows ?? ""), String(columns ?? ""), current);
        if (!grid) return { error: error ?? "Enter the rows and columns." };
        added = addedLabels(grid, current);
      }
      if (table.name === name && added.length === 0) return { error: "Nothing changed." };

      if (table.name !== name) {
        await tx.update(tables).set({ name }).where(eq(tables.id, tableId));
      }
      if (added.length > 0) {
        await tx
          .insert(zones)
          .values(added.map((label) => ({ id: crypto.randomUUID(), tableId, label })));
      }
      return { ok: true };
    });
  } catch (err) {
    if (isUniqueViolation(err, "tables_room_id_name_unique")) {
      return { error: `This room already has a table named "${name}".` };
    }
    console.error("updateTable failed", err);
    return { error: "Couldn't save the table. Nothing was changed. Please try again." };
  }

  if (result.ok) refresh();
  return result;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CHANGED_SINCE = (what: string) =>
  `This ${what} was changed since you opened the form. Close it and try again.`;

type NewTableInput = { name: string; grid: Grid; error?: undefined };

function readTable(formData: FormData): NewTableInput | { error: string } {
  const name = String(formData.get("tableName") ?? "").trim();
  if (!name) return { error: "Table name is required." };
  const { grid, error } = readGrid(
    String(formData.get("rows") ?? ""),
    String(formData.get("columns") ?? ""),
  );
  if (!grid) return { error: error ?? "Enter the rows and columns." };
  return { name, grid };
}

async function insertTable(tx: Transaction, roomId: string, { name, grid }: NewTableInput) {
  const tableId = crypto.randomUUID();
  await tx.insert(tables).values({ id: tableId, roomId, name });
  await tx.insert(zones).values(
    zoneLabels(grid)
      .flat()
      .map((label) => ({ id: crypto.randomUUID(), tableId, label })),
  );
}

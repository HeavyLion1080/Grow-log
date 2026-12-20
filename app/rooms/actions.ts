"use server";

import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { isRoomType, ROOM_TYPE_CHOICES } from "@/db/room-types";
import { events, readings, rooms, tables, zones } from "@/db/schema";
import type { Transaction } from "@/app/batches/saved-events";
import { insertRoom, insertTable, type NewTable } from "./new-room";
import { readTables } from "./new-tables";
import { roomTables, roomValues, tableValues } from "./room-values";
import { readGrid, resizeZones } from "./zone-labels";
import { byLabel } from "./zone-names";

export type RoomState = { error?: string; ok?: boolean };

/** Adds a room with its tables and their zones, all or nothing. */
export async function createRoom(formData: FormData): Promise<RoomState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const name = String(formData.get("name") ?? "").trim();
  const type = String(formData.get("type") ?? "");

  if (!name) return { error: "Room name is required." };
  if (!isRoomType(type)) return { error: `Pick a room type: ${ROOM_TYPE_CHOICES}.` };
  const read = readTables(
    formData.getAll("tableName").map(String),
    formData.getAll("rows").map(String),
    formData.getAll("columns").map(String),
  );
  if (read.error !== undefined) return { error: read.error };
  const [first, ...rest] = read.tables;

  try {
    await db.transaction(async (tx) => {
      const roomId = crypto.randomUUID();
      await insertRoom(tx, { id: roomId, name, type }, first);
      for (const table of rest) await insertTable(tx, roomId, table);
    });
  } catch (err) {
    if (isUniqueViolation(err, "rooms_name_unique")) {
      return { error: `A room named "${name}" already exists.` };
    }
    // Only if the database compares names differently from readTables, e.g. other alphabets.
    if (isUniqueViolation(err, "tables_room_id_name_unique")) {
      return { error: "Two tables have the same name. Give each table its own name. Nothing was saved." };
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
  const locked = await accessError();
  if (locked) return { error: locked };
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

function readTable(formData: FormData): (NewTable & { error?: undefined }) | { error: string } {
  const name = String(formData.get("tableName") ?? "").trim();
  if (!name) return { error: "Table name is required." };
  const { grid, error } = readGrid(
    String(formData.get("rows") ?? ""),
    String(formData.get("columns") ?? ""),
  );
  if (!grid) return { error: error ?? "Enter the rows and columns." };
  return { name, grid };
}

const STALE = "was changed after you opened this form. Nothing was saved. Cancel, then try again.";

/** Fixes a room's name or type. The new name shows on past entries too. */
export async function updateRoom(formData: FormData): Promise<RoomState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const roomId = String(formData.get("roomId") ?? "");
  const opened = String(formData.get("opened") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const type = String(formData.get("type") ?? "");

  if (!roomId) return { error: "Pick a room." };
  if (!name) return { error: "Room name is required." };
  if (!isRoomType(type)) {
    return { error: `Pick a room type: ${ROOM_TYPE_CHOICES}.` };
  }

  let result: RoomState;
  try {
    result = await db.transaction(async (tx): Promise<RoomState> => {
      const [room] = await tx.select().from(rooms).where(eq(rooms.id, roomId)).for("update");
      if (!room) return { error: "That room doesn't exist." };
      if (roomValues(room) !== opened) return { error: `This room ${STALE}` };
      await tx
        .update(rooms)
        .set({ name, type })
        .where(eq(rooms.id, roomId));
      return { ok: true };
    });
  } catch (err) {
    if (isUniqueViolation(err, "rooms_name_unique")) {
      return { error: `A room named "${name}" already exists.` };
    }
    // Returned instead of thrown so the form keeps what was typed.
    console.error("updateRoom failed", err);
    return { error: "Couldn't save the room. Nothing was changed. Please try again." };
  }

  refresh();
  return result;
}

/**
 * Locks a table, then its zones in ID order. Anything else that locks both has to do the same.
 * Saving an event in a zone waits for these locks, so it can't slip in before the zone is removed.
 */
async function lockTable(tx: Transaction, tableId: string) {
  const [table] = await tx.select().from(tables).where(eq(tables.id, tableId)).for("update");
  if (!table) return undefined;
  const tableZones = await tx
    .select({ id: zones.id, label: zones.label })
    .from(zones)
    .where(eq(zones.tableId, tableId))
    .orderBy(asc(zones.id))
    .for("update");
  return { ...table, zones: tableZones };
}

/** The labels of these zones that an event points to, also a voided one, A2 before A10. */
async function usedLabels(tx: Transaction, someZones: { id: string; label: string }[]) {
  if (someZones.length === 0) return [];
  const used = await tx
    .selectDistinct({ zoneId: events.zoneId })
    .from(events)
    .where(
      inArray(
        events.zoneId,
        someZones.map((z) => z.id),
      ),
    );
  const usedIds = new Set(used.map((e) => e.zoneId));
  return someZones
    .filter((z) => usedIds.has(z.id))
    .sort(byLabel)
    .map((z) => z.label);
}

/** "A3", "A3 and A4", or "A3, A4 and B3". */
function listOf(labels: string[]): string {
  return labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
}

/**
 * Fixes a table's name, and its rows and columns. A bigger grid adds zones. A smaller one removes
 * the zones outside it, but only if nothing was ever logged in them. All or nothing.
 */
export async function updateTable(formData: FormData): Promise<RoomState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const tableId = String(formData.get("tableId") ?? "");
  const opened = String(formData.get("opened") ?? "");
  const name = String(formData.get("tableName") ?? "").trim();
  if (!tableId) return { error: "Pick a table." };
  if (!name) return { error: "Table name is required." };
  // Tables whose labels aren't a grid, from before T13, have no rows and columns to change.
  const hasGrid = formData.has("rows");
  const { grid, error } = hasGrid
    ? readGrid(String(formData.get("rows") ?? ""), String(formData.get("columns") ?? ""))
    : { grid: undefined, error: undefined };
  if (hasGrid && !grid) return { error: error ?? "Enter the rows and columns." };

  let result: RoomState;
  try {
    result = await db.transaction(async (tx): Promise<RoomState> => {
      const table = await lockTable(tx, tableId);
      if (!table) return { error: "That table doesn't exist." };
      const labels = table.zones.map((z) => z.label);
      if (tableValues({ name: table.name, labels }) !== opened) {
        return { error: `This table ${STALE}` };
      }

      const { add, cut } = grid ? resizeZones(labels, grid) : { add: [], cut: [] };
      const cutZones = table.zones.filter((z) => cut.includes(z.label));
      const used = await usedLabels(tx, cutZones);
      if (used.length > 0) {
        return {
          error: `${listOf(used)} ${used.length === 1 ? "has" : "have"} been used in a batch's history, so ${used.length === 1 ? "it" : "they"} can't be removed. Nothing was saved.`,
        };
      }

      await tx.update(tables).set({ name }).where(eq(tables.id, tableId));
      if (cutZones.length > 0) {
        await tx.delete(zones).where(
          inArray(
            zones.id,
            cutZones.map((z) => z.id),
          ),
        );
      }
      if (add.length > 0) {
        await tx
          .insert(zones)
          .values(add.map((label) => ({ id: crypto.randomUUID(), tableId, label })));
      }
      return { ok: true };
    });
  } catch (err) {
    if (isUniqueViolation(err, "tables_room_id_name_unique")) {
      return { error: `This room already has a table named "${name}".` };
    }
    // Returned instead of thrown so the form keeps what was typed.
    console.error("updateTable failed", err);
    return { error: "Couldn't save the table. Nothing was changed. Please try again." };
  }

  refresh();
  return result;
}

/** Removes a table and its zones, only if nothing was ever logged in them. All or nothing. */
export async function removeTable(formData: FormData): Promise<RoomState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const tableId = String(formData.get("tableId") ?? "");
  const opened = String(formData.get("opened") ?? "");
  if (!tableId) return { error: "Pick a table." };

  let result: RoomState;
  try {
    result = await db.transaction(async (tx): Promise<RoomState> => {
      const table = await lockTable(tx, tableId);
      if (!table) return { error: "That table doesn't exist." };
      const labels = table.zones.map((z) => z.label);
      if (tableValues({ name: table.name, labels }) !== opened) {
        return { error: `This table ${STALE}` };
      }
      if ((await usedLabels(tx, table.zones)).length > 0) {
        return {
          error:
            "Batches have been in this table's zones, so it can't be removed. Nothing was changed.",
        };
      }
      await tx.delete(zones).where(eq(zones.tableId, tableId));
      await tx.delete(tables).where(eq(tables.id, tableId));
      return { ok: true };
    });
  } catch (err) {
    console.error("removeTable failed", err);
    return { error: "Couldn't remove the table. Nothing was changed. Please try again." };
  }

  refresh();
  return result;
}

/**
 * Removes a room with its tables and zones, only if nothing was ever logged in them. All or
 * nothing. Locks the room, then its tables, then their zones, each in ID order.
 */
export async function removeRoom(formData: FormData): Promise<RoomState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const roomId = String(formData.get("roomId") ?? "");
  const opened = String(formData.get("opened") ?? "");
  if (!roomId) return { error: "Pick a room." };

  let result: RoomState;
  try {
    result = await db.transaction(async (tx): Promise<RoomState> => {
      const [room] = await tx.select().from(rooms).where(eq(rooms.id, roomId)).for("update");
      if (!room) return { error: "That room doesn't exist." };
      const roomTableRows = await tx
        .select({ id: tables.id })
        .from(tables)
        .where(eq(tables.roomId, roomId))
        .orderBy(asc(tables.id))
        .for("update");
      const tableIds = roomTableRows.map((t) => t.id);
      if (roomTables(tableIds) !== opened) return { error: `This room ${STALE}` };
      // Removed readings count too: they're kept, and they point to the room.
      const [reading] = await tx
        .select({ id: readings.id })
        .from(readings)
        .where(eq(readings.roomId, roomId))
        .limit(1);
      if (reading) {
        return { error: "This room has readings, so it can't be removed. Nothing was changed." };
      }

      if (tableIds.length > 0) {
        const roomZones = await tx
          .select({ id: zones.id, label: zones.label })
          .from(zones)
          .where(inArray(zones.tableId, tableIds))
          .orderBy(asc(zones.id))
          .for("update");
        if ((await usedLabels(tx, roomZones)).length > 0) {
          return {
            error:
              "Batches have been in this room's zones, so it can't be removed. Nothing was changed.",
          };
        }
        await tx.delete(zones).where(inArray(zones.tableId, tableIds));
        await tx.delete(tables).where(eq(tables.roomId, roomId));
      }
      await tx.delete(rooms).where(eq(rooms.id, roomId));
      return { ok: true };
    });
  } catch (err) {
    console.error("removeRoom failed", err);
    return { error: "Couldn't remove the room. Nothing was changed. Please try again." };
  }

  refresh();
  return result;
}

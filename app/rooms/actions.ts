"use server";

import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { isRoomType, ROOM_TYPE_CHOICES } from "@/db/room-types";
import { choreChecks, chores, events, readings, roomLights, rooms, roomTargets, tableReservoirs, tables, zones } from "@/db/schema";
import type { Transaction } from "@/app/batches/saved-events";
import { addTablesToRoom, insertRoom, insertTable } from "./new-room";
import { readTables } from "./new-tables";
import { removePrograms } from "@/app/programs/turns";
import { hiddenReservoirsOf } from "@/app/reservoirs/feeding";
import { readTableSize, roomTables, roomValues, tableValues } from "./room-values";
import { labelClash, MAX_OWN_LABEL, ownLabelField, readGrid, resizeZones } from "./zone-labels";
import { batchesIn } from "./zone-check";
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
    if (isUniqueViolation(err, "rooms_name_unique")) return { error: await roomTaken(name) };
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

/** A hidden room keeps its name (T65), so say where it is. */
async function roomTaken(name: string): Promise<string> {
  const [hidden] = await db
    .select({ id: rooms.id })
    .from(rooms)
    .where(and(isNotNull(rooms.hiddenAt), eq(sql`lower(${rooms.name})`, name.toLowerCase())));
  return `A room named "${name}" already exists.${hidden ? " It's hidden: you can bring it back at the bottom of the Rooms page." : ""}`;
}

/** Adds one or more tables and their zones to a room, all or nothing (`addTablesToRoom`). */
export async function createTable(formData: FormData): Promise<RoomState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const roomId = String(formData.get("roomId") ?? "");
  if (!roomId) return { error: "Pick a room." };
  const read = readTables(
    formData.getAll("tableName").map(String),
    formData.getAll("rows").map(String),
    formData.getAll("columns").map(String),
  );
  if (read.error !== undefined) return { error: read.error };

  let result: RoomState;
  try {
    result = await db.transaction(async (tx): Promise<RoomState> => {
      const added = await addTablesToRoom(tx, roomId, read.tables);
      if (added.error) return { error: added.error };
      return { ok: true };
    });
  } catch (err) {
    // Only if the database compares names differently from roomClash, e.g. other alphabets.
    if (isUniqueViolation(err, "tables_room_id_name_unique")) {
      return {
        error: "One of these names is already used in this room or twice in the form. Nothing was saved.",
      };
    }
    // Returned instead of thrown so the form keeps what was typed.
    console.error("createTable failed", err);
    return { error: "Couldn't add the tables. Nothing was saved. Please try again." };
  }

  if (result.ok) refresh();
  return result;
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
    if (isUniqueViolation(err, "rooms_name_unique")) return { error: await roomTaken(name) };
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
    .select({ id: zones.id, spot: zones.label, ownLabel: zones.ownLabel, hiddenAt: zones.hiddenAt })
    .from(zones)
    .where(eq(zones.tableId, tableId))
    .orderBy(asc(zones.id))
    .for("update");
  return {
    ...table,
    zones: tableZones.map(({ id, spot, ownLabel, hiddenAt }) => ({ id, spot, label: ownLabel ?? spot, isHidden: hiddenAt !== null })),
  };
}

/** The zones that an event points to, also a voided one. */
async function usedZones<T extends { id: string }>(tx: Transaction, someZones: T[]): Promise<T[]> {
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
  return someZones.filter((z) => usedIds.has(z.id));
}

/** "Move or archive Gelato #4 · 1 first.", naming at most 3 batches. */
function moveFirst(inThem: { name: string }[]): string {
  const shown = inThem.slice(0, 3).map((b) => b.name);
  const more = inThem.length - shown.length;
  return `Move or archive ${listOf(more > 0 ? [...shown, `${more} more`] : shown)} first. Nothing was saved.`;
}

/** "A3", "A3 and A4", or "A3, A4 and B3". */
function listOf(labels: string[]): string {
  return labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
}

/**
 * Fixes a table's name, its rows and columns, and the grower's own zone labels (T64). A bigger grid
 * adds zones, or brings hidden ones back. A smaller one removes the zones outside it, or hides those
 * a batch was ever in (T68), and is refused while a batch is in one now. All or nothing.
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
  const size = readTableSize(String(formData.get("lengthFt") ?? ""), String(formData.get("widthFt") ?? ""));
  if (size.error !== undefined) return { error: size.error };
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
      if (tableValues(table) !== opened) return { error: `This table ${STALE}` };

      const shown = table.zones.filter((z) => !z.isHidden);
      const { add, cut } = grid ? resizeZones(shown.map((z) => z.spot), grid) : { add: [], cut: [] };
      const cutZones = shown.filter((z) => cut.includes(z.spot)).sort(byLabel);
      const inThem = await batchesIn(tx, cutZones.map((z) => z.id));
      if (inThem.length > 0) {
        const full = cutZones.filter((z) => inThem.some((b) => b.zoneId === z.id)).map((z) => z.label);
        return { error: `There's still something in ${listOf(full)}. ${moveFirst(inThem)}` };
      }

      // The label each zone ends up with. A field that isn't sent, e.g. for a cut zone, changes nothing.
      const labelOf = (spot: string, now = spot) => {
        const typed = formData.get(ownLabelField(spot));
        return typed === null ? now : String(typed).trim().replace(/\s+/g, " ") || spot;
      };
      const after = table.zones.map((z) => {
        const isHidden = cut.includes(z.spot) || (z.isHidden && !add.includes(z.spot));
        const label = isHidden ? z.label : labelOf(z.spot, z.label);
        return { ...z, label, isHidden, isNew: label !== z.label || (z.isHidden && !isHidden) };
      });
      const known = new Set(table.zones.map((z) => z.spot));
      const made = add
        .filter((spot) => !known.has(spot))
        .map((spot) => ({ id: crypto.randomUUID(), spot, label: labelOf(spot), isHidden: false, isNew: true }));
      const used = new Set((await usedZones(tx, cutZones)).map((z) => z.id));
      const gone = cutZones.filter((z) => !used.has(z.id)).map((z) => z.id);
      const all = [...after.filter((z) => !gone.includes(z.id)), ...made];
      const tooLong = all.find((z) => z.isNew && z.label !== z.spot && z.label.length > MAX_OWN_LABEL);
      if (tooLong) return { error: `A zone's label can't be longer than ${MAX_OWN_LABEL} characters. Nothing was saved.` };
      const clash = labelClash(all);
      if (clash) return { error: clash };

      await tx.update(tables).set({ name, ...size.value }).where(eq(tables.id, tableId));
      if (gone.length > 0) await tx.delete(zones).where(inArray(zones.id, gone));
      for (const z of all.filter((x) => known.has(x.spot))) {
        const was = table.zones.find((x) => x.id === z.id)!;
        if (z.label === was.label && z.isHidden === was.isHidden) continue;
        await tx
          .update(zones)
          .set({
            ownLabel: z.label === z.spot ? null : z.label,
            ...(z.isHidden !== was.isHidden && { hiddenAt: z.isHidden ? new Date() : null }),
          })
          .where(eq(zones.id, z.id));
      }
      if (made.length > 0) {
        await tx
          .insert(zones)
          .values(made.map(({ id, spot, label }) => ({ id, tableId, label: spot, ownLabel: label === spot ? null : label })));
      }
      return { ok: true };
    });
  } catch (err) {
    if (isUniqueViolation(err, "tables_room_id_name_unique")) {
      return { error: `This room already has a table named "${name}". It can be a hidden one: look under the room's tables.` };
    }
    if (isUniqueViolation(err, "zones_shown_label_unique")) {
      return { error: "Two zones would have the same label. Give each zone its own label. Nothing was saved." };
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
      if (tableValues(table) !== opened) return { error: `This table ${STALE}` };
      if ((await usedZones(tx, table.zones)).length > 0) {
        return {
          error:
            "Batches have been in this table's zones, so it can't be removed. You can hide it. Nothing was changed.",
        };
      }
      await tx.delete(zones).where(eq(zones.tableId, tableId));
      await tx.delete(tableReservoirs).where(eq(tableReservoirs.tableId, tableId));
      await removePrograms(tx, [tableId]);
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
 * Hides a room or table that's no longer used, or brings it back (T65). It leaves every form, but
 * stays in the history. Refused while a batch is in it. Locks the room, then its tables, then their
 * zones, each in ID order, so nothing can move in while it's saved (zoneError).
 */
export async function setHidden({ kind, id, isHidden }: { kind: "room" | "table"; id: string; isHidden: boolean }): Promise<RoomState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const isRoom = kind === "room";
  const what = isRoom ? "room" : "table";

  let result: RoomState;
  try {
    result = await db.transaction(async (tx): Promise<RoomState> => {
      const target = isRoom ? rooms : tables;
      const [found] = await tx.select({ id: target.id }).from(target).where(eq(target.id, String(id))).for("update");
      if (!found) return { error: `That ${what} doesn't exist.` };
      if (isHidden) {
        const tableIds = isRoom
          ? (await tx.select({ id: tables.id }).from(tables).where(eq(tables.roomId, found.id)).orderBy(asc(tables.id)).for("update")).map((t) => t.id)
          : [found.id];
        const inside =
          tableIds.length === 0
            ? []
            : await tx.select({ id: zones.id }).from(zones).where(inArray(zones.tableId, tableIds)).orderBy(asc(zones.id)).for("update");
        const inThem = await batchesIn(tx, inside.map((z) => z.id));
        if (inThem.length > 0) return { error: `There's still something in this ${what}. ${moveFirst(inThem)}` };
      }
      else {
        const back = await tx.select({ id: tables.id }).from(tables).where(isRoom ? and(eq(tables.roomId, found.id), isNull(tables.hiddenAt)) : eq(tables.id, found.id));
        const [reservoir] = await hiddenReservoirsOf(tx, back.map((t) => t.id));
        if (reservoir) return { error: `${isRoom ? "A table in this room" : "This table"} is still on ${reservoir}, which is hidden. Bring that reservoir back first, on this page.` };
      }
      await tx.update(target).set({ hiddenAt: isHidden === true ? new Date() : null }).where(eq(target.id, found.id));
      // Its code opens this one again, not the one it was moved to (T138).
      if (!isRoom && !isHidden) await tx.update(tables).set({ movedToTableId: null }).where(eq(tables.id, found.id));
      return { ok: true };
    });
  } catch (err) {
    console.error("setHidden failed", err);
    return { error: `Couldn't ${isHidden ? "hide" : "bring back"} the ${what}. Nothing was changed. Please try again.` };
  }

  if (result.ok) refresh();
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
        return { error: "This room has readings, so it can't be removed. You can hide it. Nothing was changed." };
      }
      const [ticked] = await tx.select({ id: choreChecks.id }).from(choreChecks).innerJoin(chores, eq(choreChecks.choreId, chores.id)).where(eq(chores.roomId, roomId)).limit(1);
      if (ticked) {
        return { error: "Chores were ticked in this room, so it can't be removed. You can hide it. Nothing was changed." };
      }

      if (tableIds.length > 0) {
        const roomZones = await tx
          .select({ id: zones.id, label: zones.label })
          .from(zones)
          .where(inArray(zones.tableId, tableIds))
          .orderBy(asc(zones.id))
          .for("update");
        if ((await usedZones(tx, roomZones)).length > 0) {
          return {
            error:
              "Batches have been in this room's zones, so it can't be removed. You can hide it. Nothing was changed.",
          };
        }
        await tx.delete(zones).where(inArray(zones.tableId, tableIds));
        // No batch ever stood on them, so what fed them fed nothing.
        await tx.delete(tableReservoirs).where(inArray(tableReservoirs.tableId, tableIds));
        await removePrograms(tx, tableIds);
        await tx.delete(tables).where(eq(tables.roomId, roomId));
      }
      // With no readings and no batches ever in it, its targets judged nothing.
      await tx.delete(chores).where(eq(chores.roomId, roomId));
      await tx.delete(roomLights).where(eq(roomLights.roomId, roomId));
      await tx.delete(roomTargets).where(eq(roomTargets.roomId, roomId));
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

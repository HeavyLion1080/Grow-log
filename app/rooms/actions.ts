"use server";

import { refresh } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { ROOM_TYPES, rooms, tables, zones, type RoomType } from "@/db/schema";
import { type Grid, readGrid, zoneLabels } from "./zone-labels";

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

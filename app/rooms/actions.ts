"use server";

import { refresh } from "next/cache";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { ROOM_TYPES, zones, rooms, type RoomType } from "@/db/schema";

export type CreateRoomState = { error?: string; ok?: boolean };

export async function createRoom(
  _prev: CreateRoomState,
  formData: FormData,
): Promise<CreateRoomState> {
  // TODO: check the logged-in user once logins exist.
  const name = String(formData.get("name") ?? "").trim();
  const type = String(formData.get("type") ?? "");
  const labels = [
    ...new Set(
      String(formData.get("zones") ?? "")
        .split(",")
        .map((l) => l.trim().toUpperCase())
        .filter(Boolean),
    ),
  ];

  if (!name) return { error: "Room name is required." };
  if (!ROOM_TYPES.includes(type as RoomType)) {
    return { error: "Pick a room type: clone, veg, or flower." };
  }

  const roomId = crypto.randomUUID();

  try {
    await db.transaction(async (tx) => {
      await tx.insert(rooms).values({ id: roomId, name, type: type as RoomType });
      if (labels.length > 0) {
        await tx
          .insert(zones)
          .values(labels.map((label) => ({ id: crypto.randomUUID(), roomId, label })));
      }
    });
  } catch (err) {
    if (isUniqueViolation(err, "rooms_name_unique")) {
      return { error: `A room named "${name}" already exists.` };
    }
    throw err;
  }

  refresh();
  return { ok: true };
}

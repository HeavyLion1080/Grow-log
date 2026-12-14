"use server";

import { refresh } from "next/cache";
import { db } from "@/db";
import { ROOM_TYPES, quadrants, rooms, type RoomType } from "@/db/schema";

export type CreateRoomState = { error?: string; ok?: boolean };

// Postgres unique_violation, possibly wrapped by Drizzle.
function isUniqueViolation(err: unknown, constraint: string): boolean {
  for (let e: unknown = err; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    const { code, constraint: c } = e as { code?: string; constraint?: string };
    if (code === "23505" && c === constraint) return true;
  }
  return false;
}

export async function createRoom(
  _prev: CreateRoomState,
  formData: FormData,
): Promise<CreateRoomState> {
  // TODO: check the logged-in user once logins exist.
  const name = String(formData.get("name") ?? "").trim();
  const type = String(formData.get("type") ?? "");
  const labels = [
    ...new Set(
      String(formData.get("quadrants") ?? "")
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
          .insert(quadrants)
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

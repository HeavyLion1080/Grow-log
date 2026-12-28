"use server";

import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { dayIn } from "@/app/batches/event-time";
import type { Transaction } from "@/app/batches/saved-events";
import { db } from "@/db";
import { DEFAULT_USER_ID, rooms, roomLights } from "@/db/schema";
import { dayRangeTime } from "./readings";
import { readHoursOn, readOnAt } from "./lights";
import { targetsKey } from "./targets";

// A room's light schedule (T16), saved like its targets (target-actions.ts): rows are only added and
// hidden, so what the lights were stays known.

/** `until`: the day a later change takes over from the one just saved. */
export type LightState = { error?: string; ok?: boolean; until?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const field = (formData: FormData, name: string) => String(formData.get(name) ?? "");
const STALE =
  "This room's lights changed since this form opened, maybe on another device. Close the form and open it again. This change wasn't saved.";

/** The room, locked so two saves take turns, and its light changes that count. */
async function lockLights(tx: Transaction, roomId: string) {
  const [room] = await tx.select({ id: rooms.id }).from(rooms).where(eq(rooms.id, roomId)).for("update");
  if (!room) return undefined;
  return tx
    .select({ id: roomLights.id, fromDay: roomLights.fromDay })
    .from(roomLights)
    .where(and(eq(roomLights.roomId, roomId), isNull(roomLights.removedAt)));
}

const hide = (tx: Transaction, id: string) =>
  tx.update(roomLights).set({ removedAt: new Date(), removedBy: DEFAULT_USER_ID }).where(eq(roomLights.id, id));

/** Saves the hours a room's lights are on from a day on. Saving the same day again replaces that day's. */
export async function saveLights(formData: FormData): Promise<LightState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const id = field(formData, "id");
  const roomId = field(formData, "roomId");
  if (!UUID.test(id) || !UUID.test(roomId)) return { error: "Reload the page and try again." };
  const fromDay = field(formData, "fromDay");
  if (!dayRangeTime(fromDay)) return { error: "Pick a valid date." };
  let today: string;
  try {
    today = dayIn(field(formData, "timeZone"), new Date());
  } catch {
    return { error: "Couldn't read this device's time zone." };
  }
  if (fromDay > today) return { error: "The date can't be in the future." };
  const read = readHoursOn(field(formData, "hoursOn"));
  if (read.error !== undefined) return { error: read.error };
  const onAt = readOnAt(field(formData, "onAt"), read.value);
  if (onAt.error !== undefined) return { error: onAt.error };

  let result: LightState;
  try {
    result = await db.transaction(async (tx): Promise<LightState> => {
      const saved = await lockLights(tx, roomId);
      if (!saved) return { error: "That room doesn't exist anymore. Nothing was saved." };
      const until = saved.map((t) => t.fromDay).filter((day) => day > fromDay).sort()[0];
      // Sent again after the first one saved.
      if (saved.some((t) => t.id === id)) return { ok: true, until };
      if (targetsKey(saved) !== field(formData, "opened")) return { error: STALE };
      const sameDay = saved.find((t) => t.fromDay === fromDay);
      if (sameDay) await hide(tx, sameDay.id);
      await tx.insert(roomLights).values({ id, roomId, fromDay, hoursOn: read.value, onAt: onAt.value, userId: DEFAULT_USER_ID });
      return { ok: true, until };
    });
  } catch (err) {
    console.error("saveLights failed", err);
    return { error: "Couldn't save the lights. Nothing was saved. Please try again." };
  }
  if (result.ok) refresh();
  return result;
}

/** Hides a light change saved by mistake. Its days go back to the one before it. */
export async function removeLights(formData: FormData): Promise<LightState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const id = field(formData, "id");
  const roomId = field(formData, "roomId");
  if (!UUID.test(id) || !UUID.test(roomId)) return { error: "Reload the page and try again." };
  try {
    await db.transaction(async (tx) => {
      const saved = await lockLights(tx, roomId);
      if (saved?.some((t) => t.id === id)) await hide(tx, id);
    });
  } catch (err) {
    console.error("removeLights failed", err);
    return { error: "Couldn't remove that light change. Nothing was changed. Please try again." };
  }
  refresh();
  return { ok: true };
}

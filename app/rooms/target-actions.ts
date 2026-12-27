"use server";

import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { dayIn } from "@/app/batches/event-time";
import type { Transaction } from "@/app/batches/saved-events";
import { db } from "@/db";
import { DEFAULT_USER_ID, rooms, roomTargets } from "@/db/schema";
import { dayRangeTime } from "./readings";
import { readTarget, targetsKey } from "./targets";

// A room's targets (T86). Rows are only added and hidden, so what a room was kept at stays known.

/** `until`: the day a later target takes over from the one just saved. */
export type TargetState = { error?: string; ok?: boolean; until?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const field = (formData: FormData, name: string) => String(formData.get(name) ?? "");
const STALE =
  "This room's targets changed since this form opened, maybe on another device. Close the form and open it again. This change wasn't saved.";

/** The room, locked so two saves take turns, and its targets that count. */
async function lockTargets(tx: Transaction, roomId: string) {
  const [room] = await tx.select({ id: rooms.id }).from(rooms).where(eq(rooms.id, roomId)).for("update");
  if (!room) return undefined;
  return tx
    .select({ id: roomTargets.id, fromDay: roomTargets.fromDay })
    .from(roomTargets)
    .where(and(eq(roomTargets.roomId, roomId), isNull(roomTargets.removedAt)));
}

const hide = (tx: Transaction, id: string) =>
  tx.update(roomTargets).set({ removedAt: new Date(), removedBy: DEFAULT_USER_ID }).where(eq(roomTargets.id, id));

/** Saves what a room should be kept at from a day on. Saving the same day again replaces that day's. */
export async function saveTarget(formData: FormData): Promise<TargetState> {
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
  const read = readTarget((name) => field(formData, name));
  if (read.error !== undefined) return { error: read.error };

  let result: TargetState;
  try {
    result = await db.transaction(async (tx): Promise<TargetState> => {
      const saved = await lockTargets(tx, roomId);
      if (!saved) return { error: "That room doesn't exist anymore. Nothing was saved." };
      const until = saved.map((t) => t.fromDay).filter((day) => day > fromDay).sort()[0];
      // Sent again after the first one saved.
      if (saved.some((t) => t.id === id)) return { ok: true, until };
      if (targetsKey(saved) !== field(formData, "opened")) return { error: STALE };
      const sameDay = saved.find((t) => t.fromDay === fromDay);
      if (saved.length === 0 && Object.values(read.values).every((v) => v === null)) {
        return { error: "Type at least one limit." };
      }
      if (sameDay) await hide(tx, sameDay.id);
      await tx.insert(roomTargets).values({ id, roomId, fromDay, ...read.values, userId: DEFAULT_USER_ID });
      return { ok: true, until };
    });
  } catch (err) {
    console.error("saveTarget failed", err);
    return { error: "Couldn't save the targets. Nothing was saved. Please try again." };
  }
  if (result.ok) refresh();
  return result;
}

/** Hides a target saved by mistake. Its days go back to the target before it. */
export async function removeTarget(formData: FormData): Promise<TargetState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const id = field(formData, "id");
  const roomId = field(formData, "roomId");
  if (!UUID.test(id) || !UUID.test(roomId)) return { error: "Reload the page and try again." };
  try {
    await db.transaction(async (tx) => {
      const saved = await lockTargets(tx, roomId);
      if (saved?.some((t) => t.id === id)) await hide(tx, id);
    });
  } catch (err) {
    console.error("removeTarget failed", err);
    return { error: "Couldn't remove the target. Nothing was changed. Please try again." };
  }
  refresh();
  return { ok: true };
}

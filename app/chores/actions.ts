"use server";

import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { pickedTime } from "@/app/batches/event-time";
import { db } from "@/db";
import { choreChecks, chores, DEFAULT_USER_ID, rooms } from "@/db/schema";
import { firstDayError, readChore } from "./chores";

// A room's chores (T239). A chore and its checks are hidden, never deleted, so what was done stays known.

export type ChoreState = { error?: string; ok?: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const field = (formData: FormData, name: string) => String(formData.get(name) ?? "");
const RELOAD = { error: "Reload the page and try again." };
const GONE = { error: "That chore was removed, maybe on another device. Nothing was saved." };

/** Adds a chore, with an ID from the device so it saves once, or changes one: `isNew` says which. */
export async function saveChore(formData: FormData): Promise<ChoreState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const [id, roomId] = [field(formData, "id"), field(formData, "roomId")];
  if (!UUID.test(id) || !UUID.test(roomId)) return RELOAD;
  const read = readChore((name) => field(formData, name));
  if (read.error !== undefined) return { error: read.error };
  const isNew = field(formData, "isNew") === "yes";
  const firstDay = field(formData, "firstDay");
  const dayError = isNew ? firstDayError(firstDay) : undefined;
  if (dayError) return { error: dayError };

  let result: ChoreState;
  try {
    result = await db.transaction(async (tx): Promise<ChoreState> => {
      if (!isNew) {
        const changed = await tx
          .update(chores)
          .set(read.values)
          .where(and(eq(chores.id, id), isNull(chores.removedAt)))
          .returning({ id: chores.id });
        return changed.length > 0 ? { ok: true } : GONE;
      }
      const [room] = await tx.select({ id: rooms.id }).from(rooms).where(eq(rooms.id, roomId)).for("share");
      if (!room) return { error: "That room doesn't exist anymore. Nothing was saved." };
      await tx.insert(chores).values({ id, roomId, firstDay, ...read.values, userId: DEFAULT_USER_ID }).onConflictDoNothing({ target: chores.id });
      return { ok: true };
    });
  } catch (err) {
    console.error("saveChore failed", err);
    return { error: "Couldn't save the chore. Nothing was saved. Please try again." };
  }
  refresh();
  return result;
}

/** Takes a chore off its room. */
export async function removeChore(id: string): Promise<ChoreState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!UUID.test(String(id))) return RELOAD;
  try {
    await db
      .update(chores)
      .set({ removedAt: new Date(), removedBy: DEFAULT_USER_ID })
      .where(and(eq(chores.id, id), isNull(chores.removedAt)));
  } catch (err) {
    console.error("removeChore failed", err);
    return { error: "Couldn't remove the chore. Nothing was changed. Please try again." };
  }
  refresh();
  return { ok: true };
}

/** Ticks a chore for a day, done or skipped. `id` comes from the device, so it saves once. */
export async function checkChore(formData: FormData): Promise<ChoreState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const [id, choreId, day] = [field(formData, "id"), field(formData, "choreId"), field(formData, "day")];
  if (!UUID.test(id) || !UUID.test(choreId)) return RELOAD;
  const { error: dayError } = pickedTime(day, field(formData, "timeZone"));
  if (dayError !== undefined) return { error: dayError };

  let result: ChoreState;
  try {
    result = await db.transaction(async (tx): Promise<ChoreState> => {
      const [chore] = await tx.select().from(chores).where(eq(chores.id, choreId)).for("share");
      if (!chore || chore.removedAt) return GONE;
      // Ticked that day already, on another phone or by a second tap: one is enough.
      await tx
        .insert(choreChecks)
        .values({ id, choreId, choreName: chore.name, day, isSkipped: field(formData, "skipped") === "on", userId: DEFAULT_USER_ID })
        .onConflictDoNothing();
      return { ok: true };
    });
  } catch (err) {
    console.error("checkChore failed", err);
    return { error: "Couldn't save the chore. Nothing was saved. Please try again." };
  }
  refresh();
  return result;
}

/** Takes a tick back by hiding it. */
export async function undoChore(checkId: string): Promise<ChoreState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!UUID.test(String(checkId))) return RELOAD;
  try {
    await db
      .update(choreChecks)
      .set({ removedAt: new Date(), removedBy: DEFAULT_USER_ID })
      .where(and(eq(choreChecks.id, checkId), isNull(choreChecks.removedAt)));
  } catch (err) {
    console.error("undoChore failed", err);
    return { error: "Couldn't undo it. Nothing was changed. Please try again." };
  }
  refresh();
  return { ok: true };
}

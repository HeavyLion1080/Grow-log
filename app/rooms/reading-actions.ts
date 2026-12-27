"use server";

import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { DEFAULT_USER_ID, readings, reservoirs, rooms } from "@/db/schema";
import { dayIn } from "@/app/batches/event-time";
import {
  dayRangeTime,
  readDayRange,
  readTakenAt,
  readValues,
} from "./readings";
import { readWater } from "../reservoirs/reservoirs";

export type ReadingState = { error?: string; ok?: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const field = (formData: FormData, name: string) =>
  String(formData.get(name) ?? "");
const GONE = "That room doesn't exist anymore. Nothing was saved.";

/**
 * Saves what the meter showed at one moment. The ID comes from the device, so sending the same
 * reading again, e.g. after a lost connection, saves it once.
 */
export async function addReading(formData: FormData): Promise<ReadingState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const id = field(formData, "id");
  // A room's reading, or a reservoir's (T20) if it sends that instead.
  const reservoirId = field(formData, "reservoirId");
  const placeId = reservoirId || field(formData, "roomId");
  if (!UUID.test(id) || !UUID.test(placeId))
    return { error: "Reload the page and try again." };
  const time = readTakenAt(field(formData, "takenAt"));
  if (time.error !== undefined) return { error: time.error };
  const values = reservoirId
    ? readWater(field(formData, "ec"), field(formData, "ph"), field(formData, "waterTempF"))
    : readValues(field(formData, "tempF"), field(formData, "humidity"));
  if (values.error !== undefined) return { error: values.error };

  try {
    const from = reservoirId ? reservoirs : rooms;
    const [place] = await db.select({ id: from.id }).from(from).where(eq(from.id, placeId));
    if (!place) return { error: reservoirId ? "That reservoir doesn't exist anymore. Nothing was saved." : GONE };
    await db
      .insert(readings)
      .values({
        id,
        ...(reservoirId ? { reservoirId } : { roomId: placeId }),
        takenAt: time.takenAt,
        kind: "spot",
        ...values,
        userId: DEFAULT_USER_ID,
      })
      .onConflictDoNothing({ target: readings.id });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed. The room may have been removed
    // while saving, or a value got past the checks above.
    console.error("addReading failed", err);
    return {
      error: "Couldn't save the reading. Nothing was saved. Please try again.",
    };
  }

  refresh();
  return { ok: true };
}

/**
 * Saves a day's low and high, as a controller's history shows them, in one transaction. A room has
 * one low and high per day (`readings_one_day_range`). Sending the same pair again saves it once.
 */
export async function addDayRange(formData: FormData): Promise<ReadingState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const lowId = field(formData, "lowId");
  const highId = field(formData, "highId");
  const roomId = field(formData, "roomId");
  if (![lowId, highId, roomId].every((v) => UUID.test(v)) || lowId === highId) {
    return { error: "Reload the page and try again." };
  }
  const day = field(formData, "day");
  const takenAt = dayRangeTime(day);
  if (!takenAt) return { error: "Pick a valid date." };
  let today: string;
  try {
    today = dayIn(field(formData, "timeZone"), new Date());
  } catch {
    return { error: "Couldn't read this device's time zone." };
  }
  if (day > today) return { error: "The date can't be in the future." };
  const range = readDayRange(
    {
      tempF: field(formData, "lowTempF"),
      humidity: field(formData, "lowHumidity"),
    },
    {
      tempF: field(formData, "highTempF"),
      humidity: field(formData, "highHumidity"),
    },
  );
  if (range.error !== undefined) return { error: range.error };

  let result: ReadingState;
  try {
    result = await db.transaction(async (tx): Promise<ReadingState> => {
      // Shared, so two saves don't wait on each other, but a room can't be removed meanwhile.
      const [room] = await tx
        .select({ id: rooms.id })
        .from(rooms)
        .where(eq(rooms.id, roomId))
        .for("share");
      if (!room) return { error: GONE };
      const saved = await tx
        .select({ id: readings.id })
        .from(readings)
        .where(inArray(readings.id, [lowId, highId]));
      // Sent again after the first one saved.
      if (saved.length === 2) return { ok: true };
      const taken = await tx
        .select({ id: readings.id })
        .from(readings)
        .where(
          and(
            eq(readings.roomId, roomId),
            eq(readings.takenAt, takenAt),
            inArray(readings.kind, ["day_low", "day_high"]),
            isNull(readings.removedAt),
          ),
        );
      if (taken.length > 0) return { error: DAY_TAKEN };
      const common = { roomId, takenAt, userId: DEFAULT_USER_ID };
      await tx.insert(readings).values([
        { id: lowId, kind: "day_low", ...range.low, ...common },
        { id: highId, kind: "day_high", ...range.high, ...common },
      ]);
      return { ok: true };
    });
  } catch (err) {
    // Another device saved the same day in the meantime.
    if (isUniqueViolation(err, "readings_one_day_range"))
      return { error: DAY_TAKEN };
    console.error("addDayRange failed", err);
    return {
      error:
        "Couldn't save the low and high. Nothing was saved. Please try again.",
    };
  }

  if (result.ok) refresh();
  return result;
}

const DAY_TAKEN =
  "This room already has a low and high for that day. Remove them first to type them again. Nothing was saved.";

/**
 * Hides a wrong reading. It's never deleted, so who removed it and when stay (T28b). A day's low
 * and high are removed together.
 */
export async function removeReading(formData: FormData): Promise<ReadingState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const id = field(formData, "id");
  if (!UUID.test(id)) return { error: "Reload the page and try again." };

  try {
    await db.transaction(async (tx) => {
      // Not locked yet: a day's low and high are locked together below, in ID order, so removing
      // the low on one phone and the high on another can't wait on each other.
      const [reading] = await tx
        .select()
        .from(readings)
        .where(eq(readings.id, id));
      if (!reading || reading.removedAt) return;
      const ids =
        reading.kind === "spot" || !reading.roomId
          ? [id]
          : (
              await tx
                .select({ id: readings.id })
                .from(readings)
                .where(
                  and(
                    eq(readings.roomId, reading.roomId),
                    eq(readings.takenAt, reading.takenAt),
                    inArray(readings.kind, ["day_low", "day_high"]),
                    isNull(readings.removedAt),
                  ),
                )
                .orderBy(readings.id)
                .for("update")
            ).map((r) => r.id);
      // The isNull check skips any removed by another device after the select above.
      await tx
        .update(readings)
        .set({ removedAt: new Date(), removedBy: DEFAULT_USER_ID })
        .where(and(inArray(readings.id, ids), isNull(readings.removedAt)));
    });
  } catch (err) {
    console.error("removeReading failed", err);
    return {
      error:
        "Couldn't remove the reading. Nothing was changed. Please try again.",
    };
  }

  refresh();
  return { ok: true };
}

"use server";

import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { and, asc, eq, isNull } from "drizzle-orm";
import { dayIn } from "@/app/batches/event-time";
import { formatCalendarDay } from "@/app/batches/format-day";
import type { Transaction } from "@/app/batches/saved-events";
import { dayRangeTime } from "@/app/rooms/readings";
import { targetsKey } from "@/app/rooms/targets";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { DEFAULT_USER_ID, reservoirs, rooms, tableReservoirs, tables } from "@/db/schema";
import { feedingRows, hideFeeding } from "./feeding";
import { feedingChanges, feedingNow, readReservoir, reservoirValues } from "./reservoirs";

export type ReservoirState = { error?: string; ok?: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const field = (formData: FormData, name: string) => String(formData.get(name) ?? "");
const STALE = "changed since this form opened, maybe on another device. Close the form and open it again. This change wasn't saved.";
const GONE = "That reservoir doesn't exist anymore. Nothing was saved.";

/** Adds a reservoir, or fixes its name and size if the form sends it as it was (`opened`). The ID comes from the device, so adding it twice adds it once. */
export async function saveReservoir(formData: FormData): Promise<ReservoirState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const id = field(formData, "id");
  if (!UUID.test(id)) return { error: "Reload the page and try again." };
  const read = readReservoir(field(formData, "name"), field(formData, "gallons"));
  if (read.error !== undefined) return { error: read.error };
  const { name, capacityGallons } = read;
  const opened = field(formData, "opened");

  let result: ReservoirState = { ok: true };
  try {
    if (!opened) {
      await db.insert(reservoirs).values({ id, name, capacityGallons }).onConflictDoNothing({ target: reservoirs.id });
    } else {
      result = await db.transaction(async (tx): Promise<ReservoirState> => {
        const saved = await lockReservoir(tx, id);
        if (!saved) return { error: GONE };
        // Sent again after the first one saved.
        if (reservoirValues(saved) === reservoirValues({ name, capacityGallons })) return { ok: true };
        if (reservoirValues(saved) !== opened) return { error: `This reservoir ${STALE}` };
        await tx.update(reservoirs).set({ name, capacityGallons }).where(eq(reservoirs.id, id));
        return { ok: true };
      });
    }
  } catch (err) {
    if (isUniqueViolation(err, "reservoirs_name_unique")) {
      return { error: `There's already a reservoir called ${name}, maybe a hidden one. Nothing was saved.` };
    }
    // Returned instead of thrown so the form keeps what was typed.
    console.error("saveReservoir failed", err);
    return { error: "Couldn't save the reservoir. Nothing was saved. Please try again." };
  }
  if (result.ok) refresh();
  return result;
}

/**
 * The reservoir, locked so saves take turns. Not FOR UPDATE, so a reading saved at the same time
 * doesn't wait. Before any table is locked, never after.
 */
async function lockReservoir(tx: Transaction, id: string) {
  const [saved] = await tx.select().from(reservoirs).where(eq(reservoirs.id, id)).for("no key update");
  return saved;
}

/** Tables in use, locked in ID order. */
const lockTables = (tx: Transaction) =>
  tx
    .select({ id: tables.id, name: tables.name, room: rooms.name })
    .from(tables)
    .innerJoin(rooms, eq(rooms.id, tables.roomId))
    .where(and(isNull(tables.hiddenAt), isNull(rooms.hiddenAt)))
    .orderBy(asc(tables.id))
    .for("no key update", { of: tables });

/** Saves which tables a reservoir feeds from a day on. Only the tables that change get a new row (`feedingChanges`). */
export async function saveFeeding(formData: FormData): Promise<ReservoirState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const reservoirId = field(formData, "reservoirId");
  const ticked = new Set(formData.getAll("table").map(String));
  if (![reservoirId, ...ticked].every((v) => UUID.test(v))) return { error: "Reload the page and try again." };
  const fromDay = field(formData, "fromDay");
  if (!dayRangeTime(fromDay)) return { error: "Pick a valid date." };
  let today: string;
  try {
    today = dayIn(field(formData, "timeZone"), new Date());
  } catch {
    return { error: "Couldn't read this device's time zone." };
  }
  if (fromDay > today) return { error: "The date can't be in the future." };

  let result: ReservoirState;
  try {
    result = await db.transaction(async (tx): Promise<ReservoirState> => {
      const reservoir = await lockReservoir(tx, reservoirId);
      if (!reservoir) return { error: GONE };
      const shown = await lockTables(tx);
      const saved = await feedingRows(tx);
      const shownIds = shown.map((t) => t.id);
      const { hide, add, tooEarly } = feedingChanges(saved, { reservoirId, ticked, shown: shownIds, fromDay });
      const isAllShown = [...ticked].every((id) => shownIds.includes(id));
      // Nothing to change, or sent again after the first one saved.
      if (isAllShown && hide.length === 0 && add.length === 0) return { ok: true };
      if (reservoir.hiddenAt) return { error: `${reservoir.name} is hidden. Bring it back first. Nothing was saved.` };
      if (!isAllShown || targetsKey(saved) !== field(formData, "opened")) return { error: `What feeds the tables ${STALE}` };
      if (tooEarly) {
        const table = shown.find((t) => t.id === tooEarly.tableId)!;
        return {
          error: `${table.room} · ${table.name} was put on a reservoir on ${formatCalendarDay(tooEarly.fromDay)}. Pick that day or later. If that day is wrong, untick the table on its reservoir's page from that same day first. Nothing was saved.`,
        };
      }
      await hideFeeding(tx, hide);
      if (add.length > 0) {
        await tx.insert(tableReservoirs).values(add.map((a) => ({ ...a, fromDay, userId: DEFAULT_USER_ID })));
      }
      return { ok: true };
    });
  } catch (err) {
    console.error("saveFeeding failed", err);
    return { error: "Couldn't save the tables. Nothing was saved. Please try again." };
  }
  if (result.ok) refresh();
  return result;
}

/** Hides a reservoir that's no longer used, or brings it back. Refused while it feeds a table. */
export async function setReservoirHidden({ id, isHidden }: { id: string; isHidden: boolean }): Promise<ReservoirState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!UUID.test(String(id))) return { error: "Reload the page and try again." };
  let result: ReservoirState;
  try {
    result = await db.transaction(async (tx): Promise<ReservoirState> => {
      const reservoir = await lockReservoir(tx, id);
      if (!reservoir) return { error: "That reservoir doesn't exist." };
      if (isHidden) {
        const used = await lockTables(tx);
        const now = feedingNow(await feedingRows(tx));
        const fed = used.filter((t) => now.get(t.id)?.reservoirId === id);
        if (fed.length > 0) {
          return {
            error: `${reservoir.name} still feeds ${fed.map((t) => `${t.room} · ${t.name}`).join(", ")}. Take ${fed.length === 1 ? "it" : "them"} off first. Nothing was changed.`,
          };
        }
      }
      await tx.update(reservoirs).set({ hiddenAt: isHidden === true ? new Date() : null }).where(eq(reservoirs.id, id));
      return { ok: true };
    });
  } catch (err) {
    console.error("setReservoirHidden failed", err);
    return { error: `Couldn't ${isHidden ? "hide" : "bring back"} the reservoir. Nothing was changed. Please try again.` };
  }
  if (result.ok) refresh();
  return result;
}

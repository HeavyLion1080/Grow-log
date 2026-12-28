"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { accessError } from "@/app/access/require-access";
import { batchStatus } from "@/app/batches/batch-status";
import { dayIn, pickedTime } from "@/app/batches/event-time";
import { parseHeight } from "@/app/batches/growth";
import { MAX_NOTES_LENGTH } from "@/app/batches/limits";
import { splitBatch } from "@/app/batches/actions";
import { loadBatches } from "@/app/batches/batch-data";
import { readActiveEvents } from "@/app/batches/saved-events";
import { isId } from "@/app/notes/tag-checks";
import { db } from "@/db";
import { batches, DEFAULT_USER_ID, plantChoices, plantMarks, plantPlaces } from "@/db/schema";
import { firstBatch, lockPlants, PLACES_NOW, type SeenPlant } from "./check-plants";
import { isMarkKind } from "./marks";
import { addPlants } from "./new-plants";
import { loadPlants } from "./plant-data";
import { plantName } from "./plants";

// Plants with an ID of their own (T320, T113). None of this changes a batch's plant count or numbers.

export type PlantState = { error?: string; ok?: boolean };

/** Gives a batch's plants the IDs they miss, e.g. one from before plants had them. `missing` is how many the page said. */
export async function givePlantIds(batchId: string, missing: number): Promise<PlantState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!isId(batchId)) return { error: "That batch doesn't exist." };
  let result: PlantState;
  try {
    result = await db.transaction(async (tx): Promise<PlantState> => {
      const [batch] = await tx.select({ startingPlantCount: batches.startingPlantCount }).from(batches).where(eq(batches.id, batchId)).for("update");
      if (!batch) return { error: "That batch doesn't exist." };
      const { rows } = await tx.execute<{ here: number }>(sql`${PLACES_NOW} SELECT count(*)::int AS here FROM places_now WHERE batch_id = ${batchId} AND NOT is_gone`);
      const { plantCount } = batchStatus(batch.startingPlantCount, await readActiveEvents(tx, batchId));
      // Nothing left to add if it was tapped twice, or on two phones.
      await addPlants(tx, [{ batchId, count: Math.min(plantCount - rows[0].here, Number(missing) || 0) }]);
      return { ok: true };
    });
  } catch (err) {
    console.error("givePlantIds failed", err);
    return { error: "Couldn't give the plants their IDs. Please try again." };
  }
  refresh();
  return result;
}

/**
 * Says something about where plants are: in this batch after a split, gone, or back again. `seen` is how
 * the page showed them. Can be sent again safely.
 */
export async function placePlants(seen: SeenPlant[], batchId: string, isGone: boolean): Promise<PlantState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const list = Array.isArray(seen) ? seen : [];
  if (!isId(batchId) || list.length === 0 || !list.every((s) => isId(s.id) && isId(s.batchId))) return { error: "Pick a plant." };
  let result: PlantState;
  try {
    result = await db.transaction(async (tx): Promise<PlantState> => {
      const { error, now } = await lockPlants(tx, list);
      if (now.size === list.length && [...now.values()].every((p) => p.batchId === batchId && p.isGone === isGone)) return { ok: true };
      if (error) return { error };
      const target = await firstBatch(tx, batchId);
      for (const from of new Set(list.map((s) => s.batchId))) {
        if (!target || (await firstBatch(tx, from)) !== target) return { error: "A plant can only go to a batch it was split into." };
      }
      await tx.insert(plantPlaces).values(list.map((s) => ({ plantId: s.id, batchId, isGone: isGone === true, userId: DEFAULT_USER_ID })));
      return { ok: true };
    });
  } catch (err) {
    console.error("placePlants failed", err);
    return { error: "Couldn't save it. Please try again." };
  }
  refresh();
  return result;
}

/** Where in its zone a plant stands, one of 3 by 3, or nowhere in particular. */
export async function setSpot(plantId: string, batchId: string, zoneId: string, spot: number | null): Promise<PlantState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (![plantId, batchId, zoneId].every(isId)) return { error: "That plant isn't in a zone." };
  if (spot !== null && !(Number.isInteger(spot) && spot >= 1 && spot <= 9)) return { error: "Pick one of the 9 spots." };
  let result: PlantState;
  try {
    result = await db.transaction(async (tx): Promise<PlantState> => {
      const { error } = await lockPlants(tx, [{ id: plantId, batchId, isGone: false }]);
      if (error) return { error };
      await tx.insert(plantPlaces).values({ plantId, batchId, spot, zoneId: spot === null ? null : zoneId, userId: DEFAULT_USER_ID });
      return { ok: true };
    });
  } catch (err) {
    console.error("setSpot failed", err);
    return { error: "Couldn't save the spot. Please try again." };
  }
  refresh();
  return result;
}

/** Saves how a plant differs from the rest of its batch. */
export async function markPlant(formData: FormData): Promise<PlantState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const get = (name: string) => String(formData.get(name) ?? "").trim();
  const [id, plantId, batchId, what] = [get("id"), get("plantId"), get("batchId"), get("what")];
  const notes = get("notes").replaceAll("\r\n", "\n");
  const isOther = what === "other";
  const { occurredAt: seenAt, error: dateError } = pickedTime(get("date"), get("timeZone"));
  if (![id, plantId, batchId].every(isId)) return { error: "That plant doesn't exist." };
  if (!isMarkKind(what)) return { error: "Pick what's different." };
  if (!isOther && get("more") !== "yes" && get("more") !== "no") return { error: "Pick which way it's different." };
  if (isOther && !notes) return { error: "Write what's different." };
  if (dateError !== undefined) return { error: dateError };
  if (notes.length > MAX_NOTES_LENGTH) return { error: `Notes can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  const height = what === "height" && get("height") ? parseHeight(get("height")) : undefined;
  if (height?.error !== undefined) return { error: height.error };
  const mark = { what, isMore: isOther ? null : get("more") === "yes", heightCm: height?.cm ?? null, notes: notes || null };
  let result: PlantState;
  try {
    result = await db.transaction(async (tx): Promise<PlantState> => {
      const { error } = await lockPlants(tx, [{ id: plantId, batchId, isGone: false }]);
      // Sent again after its answer got lost.
      const [saved] = await tx.select().from(plantMarks).where(eq(plantMarks.id, id));
      if (saved) {
        const isSame = saved.plantId === plantId && saved.what === what && saved.isMore === mark.isMore && Math.abs((saved.heightCm ?? 0) - (mark.heightCm ?? 0)) < 0.1 && saved.notes === mark.notes;
        return isSame ? { ok: true } : { error: "This was saved already, with what you typed before. Reload the page to see it, then remove it there if it's wrong." };
      }
      if (error) return { error };
      await tx.insert(plantMarks).values({ id, plantId, batchId, ...mark, seenAt, userId: DEFAULT_USER_ID });
      return { ok: true };
    });
  } catch (err) {
    console.error("markPlant failed", err);
    return { error: "Couldn't save it. Please try again." };
  }
  refresh();
  return result;
}

/** Takes back what was said about a plant. The row stays, hidden. */
export async function removeMark(id: string): Promise<PlantState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!isId(id)) return { error: "That isn't there any more." };
  try {
    await db.update(plantMarks).set({ removedAt: sql`now()`, removedBy: DEFAULT_USER_ID }).where(and(eq(plantMarks.id, id), isNull(plantMarks.removedAt)));
  } catch (err) {
    console.error("removeMark failed", err);
    return { error: "Couldn't remove it. Please try again." };
  }
  refresh();
  return { ok: true };
}

/** Says whether a plant that's different counts in its batch's averages (T114). The newest answer counts. */
export async function choosePlant(plantId: string, batchId: string, choice: string, notes: string): Promise<PlantState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (![plantId, batchId].every(isId)) return { error: "That plant doesn't exist." };
  if (choice !== "count" && choice !== "leave_out") return { error: "Pick what to do with it." };
  const text = String(notes ?? "").trim();
  if (text.length > 500) return { error: "What caused it can't be longer than 500 characters." };
  let result: PlantState;
  try {
    result = await db.transaction(async (tx): Promise<PlantState> => {
      const { error } = await lockPlants(tx, [{ id: plantId, batchId, isGone: false }]);
      if (error) return { error };
      await tx.insert(plantChoices).values({ plantId, batchId, choice, notes: text || null, userId: DEFAULT_USER_ID });
      return { ok: true };
    });
  } catch (err) {
    console.error("choosePlant failed", err);
    return { error: "Couldn't save it. Please try again." };
  }
  refresh();
  return result;
}

/**
 * Gives one plant a batch of its own (T114): a normal split into it and the rest, both in the same zone,
 * and then says which plant went where. If only that last part fails, the batch pages ask which.
 */
export async function splitOffPlant(plantId: string, batchId: string, timeZone: string, notes: string): Promise<PlantState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (![plantId, batchId].every(isId)) return { error: "That plant doesn't exist." };
  let day: string;
  try {
    day = dayIn(String(timeZone), new Date());
  } catch {
    return { error: "Couldn't read this device's time zone." };
  }
  const load = async () => {
    const { batches: all } = await loadBatches();
    const byId = new Map(all.map((b) => [b.id, b]));
    return { byId, plants: await loadPlants((id) => byId.get(id)) };
  };
  const { byId, plants } = await load();
  const batch = byId.get(batchId);
  const own = plants.filter((p) => p.batchId === batchId && !p.isGone);
  const plant = own.find((p) => p.id === plantId);
  if (!batch || batch.splitInto || !plant) return { error: "This plant was changed since the page opened, maybe on another phone. Nothing was saved. Check it and try again." };
  if (batch.plantCount < 2) return { error: "It's the only plant in its batch already." };
  if (!batch.zoneId) return { error: "This batch has no zone yet. Split it with the Split button." };
  const taken = new Set(batch.takenLabels.map((l) => l.toLowerCase()));
  const free = (label: string) => {
    let next = label;
    for (let n = 2; taken.has(next.toLowerCase()); n++) next = `${label} ${n}`;
    return next;
  };
  const [ownLabel, restLabel] = [free(`${batch.label} ${plantName(plant.code).toLowerCase()}`), free(`${batch.label} rest`)];
  const { zoneId, isMother } = batch;
  const split = await splitBatch({
    batchId, date: day, timeZone, notes: String(notes ?? ""),
    parts: [{ label: restLabel, plantCount: batch.plantCount - 1, isMother, zoneId }, { label: ownLabel, plantCount: 1, isMother, zoneId }],
  });
  if (!split.ok) {
    return { error: split.isStale ? "It's in a drying room, so split it with the Split button, which asks about the harvest." : (split.error ?? "Couldn't split it. Please try again.") };
  }
  const parts = (await load()).byId.get(batchId)?.splitInto ?? [];
  const partOf = (label: string) => parts.find((p) => p.label === label)?.id;
  const [ownId, restId] = [partOf(ownLabel), partOf(restLabel)];
  if (ownId) await placePlants([{ id: plant.id, batchId, isGone: false }], ownId, false);
  // Only if every plant has an ID, or nobody knows which ones are missing.
  if (restId && own.length === batch.plantCount) {
    await placePlants(own.filter((p) => p !== plant).map((p) => ({ id: p.id, batchId, isGone: false })), restId, false);
  }
  return { ok: true };
}

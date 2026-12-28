"use server";

import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { MAX_NOTES_LENGTH } from "@/app/batches/limits";
import { readNumber, readTakenAt } from "@/app/rooms/readings";
import { db } from "@/db";
import { MAX_GALLONS } from "@/db/readings";
import { FILL_KINDS, PH_ADJUSTERS } from "@/db/recipe-units";
import { DEFAULT_USER_ID, programChecks, readings, recipes, reservoirFills, reservoirs } from "@/db/schema";
import { readWater } from "./reservoirs";

export type FillState = { error?: string; ok?: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const field = (formData: FormData, name: string) => String(formData.get(name) ?? "");

/**
 * Saves a fill or top-up, and its EC, pH and water temp as a normal reading, together. Both IDs come
 * from the device, so sending it twice saves it once. The recipe can be one that was changed since
 * the form opened: that version is what the grower saw and mixed.
 */
export async function saveFill(formData: FormData): Promise<FillState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const [id, readingId, reservoirId, recipeId] = ["id", "readingId", "reservoirId", "recipeId"].map((n) => field(formData, n));
  if (![id, readingId, reservoirId].every((v) => UUID.test(v)) || (recipeId && !UUID.test(recipeId))) {
    return { error: "Reload the page and try again." };
  }
  const kind = FILL_KINDS.find((k) => k === field(formData, "kind"));
  if (!kind) return { error: "Pick whether it was filled new or topped up." };
  const time = readTakenAt(field(formData, "takenAt"));
  if (time.error !== undefined) return { error: time.error };
  const gallons = readNumber(field(formData, "gallons"), "Gallons", 0.1, MAX_GALLONS, "");
  if (gallons.error !== undefined) return { error: gallons.error };
  const typed = ["ec", "ph", "waterTempF"].map((n) => field(formData, n));
  const water = typed.some((v) => v.trim()) ? readWater(typed[0], typed[1], typed[2]) : undefined;
  if (water?.error !== undefined) return { error: water.error };
  const adjusted = readAdjuster(formData);
  if (adjusted.error !== undefined) return { error: adjusted.error };
  const notes = field(formData, "notes").trim();
  if (notes.length > MAX_NOTES_LENGTH) return { error: `Notes can't be longer than ${MAX_NOTES_LENGTH} characters.` };

  let result: FillState;
  try {
    result = await db.transaction(async (tx): Promise<FillState> => {
      const [reservoir] = await tx.select({ id: reservoirs.id }).from(reservoirs).where(eq(reservoirs.id, reservoirId)).for("no key update");
      if (!reservoir) return { error: "That reservoir doesn't exist anymore. Nothing was saved." };
      // Sent again after the first one saved.
      const [saved] = await tx.select({ id: reservoirFills.id }).from(reservoirFills).where(eq(reservoirFills.id, id));
      if (saved) return { ok: true };
      if (recipeId) {
        const [recipe] = await tx.select({ id: recipes.id }).from(recipes).where(eq(recipes.id, recipeId));
        if (!recipe) return { error: "That recipe doesn't exist anymore. Nothing was saved." };
      }
      const common = { reservoirId, userId: DEFAULT_USER_ID };
      if (water) await tx.insert(readings).values({ id: readingId, ...common, takenAt: time.takenAt, kind: "spot", ...water });
      await tx.insert(reservoirFills).values({
        id,
        ...common,
        kind,
        filledAt: time.takenAt,
        gallons: gallons.value,
        recipeId: recipeId || null,
        readingId: water ? readingId : null,
        ...adjusted.value,
        notes: notes || null,
      });
      return { ok: true };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("saveFill failed", err);
    return { error: "Couldn't save the fill. Nothing was saved. Please try again." };
  }
  if (result.ok) refresh();
  return result;
}

/** pH up or down that went in, and how much of it. */
function readAdjuster(formData: FormData): { value: { phAdjuster: (typeof PH_ADJUSTERS)[number] | null; phMl: number | null }; error?: undefined } | { error: string } {
  const ml = readNumber(field(formData, "phMl"), "pH up or down", 0.1, 10000, " ml");
  if (ml.error !== undefined) return { error: ml.error };
  if (ml.value === null) return { value: { phAdjuster: null, phMl: null } };
  const phAdjuster = PH_ADJUSTERS.find((a) => a === field(formData, "phAdjuster"));
  return phAdjuster ? { value: { phAdjuster, phMl: ml.value } } : { error: "Pick pH up or pH down." };
}

/** Adds what was measured or put in once a fill had mixed (T282), so it shows as one with the fill. */
export async function measureFill(formData: FormData): Promise<FillState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const [id, readingId] = ["id", "readingId"].map((n) => field(formData, n));
  if (!UUID.test(id) || !UUID.test(readingId)) return { error: "Reload the page and try again." };
  const time = readTakenAt(field(formData, "takenAt"));
  if (time.error !== undefined) return { error: time.error };
  const typed = ["ec", "ph", "waterTempF"].map((n) => field(formData, n));
  const water = typed.some((v) => v.trim()) ? readWater(typed[0], typed[1], typed[2]) : undefined;
  if (water?.error !== undefined) return { error: water.error };
  const adjusted = readAdjuster(formData);
  if (adjusted.error !== undefined) return { error: adjusted.error };
  if (!water && adjusted.value.phMl === null) return { error: "Type at least one of them." };

  let result: FillState;
  try {
    result = await db.transaction(async (tx): Promise<FillState> => {
      const [fill] = await tx.select().from(reservoirFills).where(eq(reservoirFills.id, id)).for("no key update");
      if (!fill || fill.removedAt) return { error: "That fill was removed. Reload the page." };
      // Sent again after the first one saved.
      if (fill.readingId === readingId) return { ok: true };
      if (time.takenAt < fill.filledAt) return { error: "That's before the fill. Pick when you measured it." };
      if (water && fill.readingId) {
        const [old] = await tx.select({ removedAt: readings.removedAt }).from(readings).where(eq(readings.id, fill.readingId));
        if (!old.removedAt) return { error: "This fill has its EC and pH already. Reload the page." };
      }
      if (adjusted.value.phMl !== null && fill.phMl !== null) return { error: "This fill has its pH up or down already. Reload the page." };
      if (water) await tx.insert(readings).values({ id: readingId, reservoirId: fill.reservoirId, userId: DEFAULT_USER_ID, takenAt: time.takenAt, kind: "spot", ...water });
      await tx
        .update(reservoirFills)
        .set({ ...(water && { readingId }), ...(adjusted.value.phMl !== null && adjusted.value) })
        .where(eq(reservoirFills.id, id));
      return { ok: true };
    });
  } catch (err) {
    console.error("measureFill failed", err);
    return { error: "Couldn't save it. Nothing was saved. Please try again." };
  }
  if (result.ok) refresh();
  return result;
}

/** Hides a fill logged by mistake, with the reading saved with it. */
export async function removeFill(formData: FormData): Promise<FillState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const id = field(formData, "id");
  if (!UUID.test(id)) return { error: "Reload the page and try again." };
  const removed = { removedAt: new Date(), removedBy: DEFAULT_USER_ID };
  try {
    const isTurn = await db.transaction(async (tx) => {
      // From a program: undone there, or its next turn would count from a fill that never was (T338).
      const [turn] = await tx.select({ id: programChecks.id }).from(programChecks).where(and(eq(programChecks.fillId, id), isNull(programChecks.removedAt))).for("update");
      if (turn) return true;
      const [fill] = await tx
        .update(reservoirFills)
        .set(removed)
        .where(and(eq(reservoirFills.id, id), isNull(reservoirFills.removedAt)))
        .returning({ readingId: reservoirFills.readingId });
      if (fill?.readingId) await tx.update(readings).set(removed).where(and(eq(readings.id, fill.readingId), isNull(readings.removedAt)));
      return false;
    });
    if (isTurn) return { error: "This fill is a turn of the feeding program. Undo it next to the program instead, on this reservoir's page." };
  } catch (err) {
    console.error("removeFill failed", err);
    return { error: "Couldn't remove the fill. Nothing was changed. Please try again." };
  }
  refresh();
  return { ok: true };
}

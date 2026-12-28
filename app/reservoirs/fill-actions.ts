"use server";

import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { MAX_NOTES_LENGTH } from "@/app/batches/limits";
import { readNumber, readTakenAt } from "@/app/rooms/readings";
import { db } from "@/db";
import { MAX_GALLONS } from "@/db/readings";
import { FILL_KINDS } from "@/db/recipe-units";
import { DEFAULT_USER_ID, readings, recipes, reservoirFills, reservoirs } from "@/db/schema";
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

/** Hides a fill logged by mistake, with the reading saved with it. */
export async function removeFill(formData: FormData): Promise<FillState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const id = field(formData, "id");
  if (!UUID.test(id)) return { error: "Reload the page and try again." };
  const removed = { removedAt: new Date(), removedBy: DEFAULT_USER_ID };
  try {
    await db.transaction(async (tx) => {
      const [fill] = await tx
        .update(reservoirFills)
        .set(removed)
        .where(and(eq(reservoirFills.id, id), isNull(reservoirFills.removedAt)))
        .returning({ readingId: reservoirFills.readingId });
      if (!fill?.readingId) return;
      await tx.update(readings).set(removed).where(and(eq(readings.id, fill.readingId), isNull(readings.removedAt)));
    });
  } catch (err) {
    console.error("removeFill failed", err);
    return { error: "Couldn't remove the fill. Nothing was changed. Please try again." };
  }
  refresh();
  return { ok: true };
}

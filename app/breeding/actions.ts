"use server";

import { and, eq, isNotNull, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { accessError } from "@/app/access/require-access";
import { isId } from "@/app/notes/tag-checks";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { batches, crosses, DEFAULT_USER_ID, events, phenos, pollen, seedLots, strains } from "@/db/schema";
import { dayIn, pickedTime } from "../batches/event-time";
import type { SaveState } from "../save-form";
import { insertStrain } from "../strains/new-strain";
import { checkStrainFields } from "../strains/strain-checks";
import { crossKey, lotKey, pollenKey, readCross, readLot, readPollen, readTraits } from "./crosses";
import { countingEvent, crossError } from "./save-breeding";

// Changing a cross, pollen, seeds and a pheno's traits (T118 to T121). Pollinating and collecting pollen are
// events, so logEvent saves those.

const CHANGED = "This was changed after you opened this form. Nothing was saved. Press Cancel, then open it again.";
const UNDONE = "This cross was undone on the mother's page, maybe on another phone. Nothing was saved.";
const getter = (formData: FormData) => (name: string) => String(formData.get(name) ?? "");

/** Runs one save, and says so if it failed, so the form keeps what was typed. */
async function saved(name: string, run: Parameters<typeof db.transaction<SaveState>>[0]): Promise<SaveState> {
  let result: SaveState;
  try {
    result = await db.transaction(run);
  } catch (err) {
    if (isUniqueViolation(err, "strains_name_breeder_unique")) {
      return { error: "That strain name with that breeder is on your list already. Pick it from the list, or type another name." };
    }
    console.error(`${name} failed`, err);
    return { error: "Couldn't save it. Nothing was changed. Please try again." };
  }
  if (result.ok) refresh();
  return result;
}

/** Changes the father's side of a cross. Its day is fixed on the mother's batch. */
export async function updateCross(formData: FormData): Promise<SaveState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const get = getter(formData);
  const [id, timeZone] = [get("crossId"), get("timeZone")];
  const read = readCross(get);
  if (read.error !== undefined) return { error: read.error };
  if (!isId(id)) return { error: "Unknown cross." };
  if (pickedTime("2026-01-01", timeZone).error !== undefined) return { error: "Reload the page and try again." };
  return saved("updateCross", async (tx) => {
    const [cross] = await tx.select().from(crosses).where(eq(crosses.id, id)).for("update");
    if (!cross) return { error: "That cross isn't in the app any more." };
    if (crossKey(cross) !== get("opened")) return { error: CHANGED };
    const [event] = await tx.select({ phenoId: batches.phenoId }).from(events).innerJoin(batches, eq(batches.id, events.batchId)).where(eq(events.id, cross.eventId));
    const now = await countingEvent(tx, cross.eventId);
    if (!now) return { error: UNDONE };
    const blocker = await crossError(tx, read.value, { motherPhenoId: event.phenoId, day: dayIn(timeZone, now.occurredAt), timeZone, crossId: id });
    if (blocker) return { error: blocker };
    await tx.update(crosses).set(read.value).where(eq(crosses.id, id));
    return { ok: true };
  });
}

/** Changes how much pollen there was, where it's kept, or that the rest is gone. */
export async function updatePollen(formData: FormData): Promise<SaveState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const get = getter(formData);
  const id = get("pollenId");
  const read = readPollen(get);
  if (read.error !== undefined) return { error: read.error };
  if (!isId(id)) return { error: "Unknown pollen." };
  const goneOn = get("goneOn");
  if (goneOn && pickedTime(goneOn, get("timeZone")).error !== undefined) return { error: "Pick a valid day that isn't in the future." };
  return saved("updatePollen", async (tx) => {
    const [kept] = await tx.select().from(pollen).where(eq(pollen.id, id)).for("update");
    if (!kept) return { error: "That pollen isn't in the app any more." };
    if (pollenKey(kept) !== get("opened")) return { error: CHANGED };
    if (read.value.unit !== kept.unit) {
      const used = await tx.select({ eventId: crosses.eventId }).from(crosses).where(and(eq(crosses.pollenId, id), isNotNull(crosses.pollenUsed)));
      for (const c of used) if (await countingEvent(tx, c.eventId)) return { error: `A cross used some of it already, counted in ${kept.unit}. Keep that.` };
    }
    await tx.update(pollen).set({ ...read.value, goneOn: goneOn || null }).where(eq(pollen.id, id));
    return { ok: true };
  });
}

/** Adds seeds, from a cross or bought, or changes ones that were added. A new strain is saved along with them. */
export async function saveSeedLot(formData: FormData): Promise<SaveState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const get = getter(formData);
  const [id, crossId, strainId] = [get("lotId"), get("crossId"), get("strainId")];
  // Today where the day starts first. The form already stops at the grower's own today.
  const read = readLot(get, new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10));
  if (read.error !== undefined) return { error: read.error };
  if ((id && !isId(id)) || (crossId && !isId(crossId))) return { error: "Unknown seeds." };
  const isFeminized = { yes: true, no: false }[get("isFeminized")] ?? null;
  const isNew = strainId === "new";
  const strain = isNew ? checkStrainFields({ name: get("strainName"), breeder: get("breeder"), cross: get("cross"), origin: "seed", isAutoflower: get("isAutoflower") === "on" }) : undefined;
  if (strain?.error !== undefined) return { error: strain.error };
  if (!id && !isNew && !isId(strainId)) return { error: "Pick what the seeds are called." };
  return saved("saveSeedLot", async (tx) => {
    if (id) {
      const [lot] = await tx.select().from(seedLots).where(eq(seedLots.id, id)).for("update");
      if (!lot) return { error: "Those seeds aren't in the app any more." };
      if (lotKey(lot) !== get("opened")) return { error: CHANGED };
      const popped = await tx.$count(phenos, eq(phenos.seedLotId, id));
      if (read.value.seedCount < popped) return { error: `${popped} were popped already, so there can't have been fewer.` };
      await tx.update(seedLots).set({ ...read.value, isFeminized: lot.crossId ? null : isFeminized }).where(eq(seedLots.id, id));
      return { ok: true };
    }
    if (crossId) {
      const [cross] = await tx.select({ eventId: crosses.eventId }).from(crosses).where(eq(crosses.id, crossId)).for("share");
      if (!cross) return { error: "That cross isn't in the app any more." };
      if (!(await countingEvent(tx, cross.eventId))) return { error: UNDONE };
    }
    let useId = strainId.toLowerCase();
    if (strain) {
      useId = crypto.randomUUID();
      await insertStrain(tx, { ...strain, id: useId }, []);
    } else {
      const [found] = await tx.select({ id: strains.id }).from(strains).where(eq(strains.id, useId)).for("share");
      if (!found) return { error: "That strain isn't in the app any more. Pick another one." };
    }
    await tx.insert(seedLots).values({ ...read.value, strainId: useId, crossId: crossId || null, isFeminized: crossId ? null : isFeminized, userId: DEFAULT_USER_ID });
    return { ok: true };
  });
}

/** Takes away seeds that were added by mistake. Not once one was popped. */
export async function removeSeedLot(formData: FormData): Promise<SaveState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const id = String(formData.get("lotId") ?? "");
  if (!isId(id)) return { error: "Unknown seeds." };
  return saved("removeSeedLot", async (tx) => {
    await tx.select({ id: seedLots.id }).from(seedLots).where(eq(seedLots.id, id)).for("update");
    if ((await tx.$count(phenos, eq(phenos.seedLotId, id))) > 0) return { error: "Plants were popped from these seeds, so they have to stay." };
    await tx.delete(seedLots).where(eq(seedLots.id, id));
    return { ok: true };
  });
}

/** Saves what a breeder wants to know about a pheno that isn't logged anywhere else (T121). */
export async function savePhenoTraits(formData: FormData): Promise<SaveState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const get = getter(formData);
  const id = get("phenoId");
  const read = readTraits(get);
  if (read.error !== undefined) return { error: read.error };
  if (!isId(id)) return { error: "Unknown pheno." };
  return saved("savePhenoTraits", async (tx) => {
    // Compared in the database, since jsonb keeps its own order of keys.
    const rows = await tx.select({ isSame: sql<boolean>`${phenos.traits} = ${get("opened") || "{}"}::jsonb` }).from(phenos).where(eq(phenos.id, id)).for("no key update");
    if (rows.length === 0) return { error: "That pheno isn't in the app any more." };
    if (!rows[0].isSame) return { error: CHANGED };
    await tx.update(phenos).set({ traits: read.value }).where(eq(phenos.id, id));
    return { ok: true };
  });
}

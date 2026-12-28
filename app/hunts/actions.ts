"use server";

import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { batchNames } from "@/app/batches/saved-events";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { batches, huntBatches, hunts, phenos } from "@/db/schema";
import { isQuestion } from "./hunt-questions";
import { controlEditText, huntEditText, huntNameError } from "./hunt-checks";
import { deleteFromHunt, HUNT_GONE as GONE, joinHunt, lockHunt, noteHuntEdit, sortBySplit, strainQuestion } from "./save-hunt";

// Pheno hunts (T305): their name, and which batches are in them. Always lock the hunt before its batches.

export type HuntState = { error?: string; id?: string; ok?: boolean };
export type HuntBatchesState = {
  error?: string;
  changed?: number;
  /** Not saved: a second strain. Send this back as acceptedStrains to save anyway. */
  question?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Adds an empty hunt. */
export async function createHunt(formData: FormData): Promise<HuntState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const name = String(formData.get("name") ?? "").trim();
  const nameError = huntNameError(name);
  if (nameError) return { error: nameError };

  const id = crypto.randomUUID();
  try {
    await db.insert(hunts).values({ id, name });
  } catch (err) {
    if (isUniqueViolation(err, "hunts_name_unique")) return { error: `A hunt named "${name}" already exists.` };
    console.error("createHunt failed", err);
    return { error: "Couldn't add the hunt. Nothing was saved. Please try again." };
  }
  refresh();
  return { ok: true, id };
}

/** Gives a hunt another name. Refused if it was renamed since the form opened (`opened`). */
export async function renameHunt(formData: FormData): Promise<HuntState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const huntId = String(formData.get("huntId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const opened = String(formData.get("opened") ?? "");
  const nameError = huntNameError(name);
  if (!UUID.test(huntId)) return { error: GONE };
  if (nameError) return { error: nameError };

  let result: HuntState;
  try {
    result = await db.transaction(async (tx): Promise<HuntState> => {
      const hunt = await lockHunt(tx, huntId);
      if (!hunt) return { error: GONE };
      if (hunt.name !== opened) {
        return { error: `This hunt was renamed to "${hunt.name}" since you opened this form. Nothing was saved.` };
      }
      await tx.update(hunts).set({ name }).where(eq(hunts.id, huntId));
      return { ok: true };
    });
  } catch (err) {
    if (isUniqueViolation(err, "hunts_name_unique")) return { error: `A hunt named "${name}" already exists.` };
    console.error("renameHunt failed", err);
    return { error: "Couldn't rename the hunt. Nothing was saved. Please try again." };
  }
  refresh();
  return result;
}

/** Removes a hunt with no batches left in it, e.g. one added by mistake. */
export async function removeHunt(huntId: string): Promise<HuntState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!UUID.test(String(huntId))) return { error: GONE };

  let result: HuntState;
  try {
    result = await db.transaction(async (tx): Promise<HuntState> => {
      const hunt = await lockHunt(tx, huntId);
      if (!hunt) return { error: GONE };
      const rows = await tx
        .select({ id: batches.id, splitEventId: batches.splitEventId })
        .from(huntBatches)
        .innerJoin(batches, eq(batches.id, huntBatches.batchId))
        .where(eq(huntBatches.huntId, huntId))
        .orderBy(asc(batches.id))
        .for("update", { of: batches });
      // What the page doesn't list, so can't be taken out there: split originals, and batches from an
      // undone split. They don't keep a hunt that looks empty.
      const { listed } = await sortBySplit(tx, rows);
      if (listed.length > 0) {
        return { error: "This hunt still has batches in it. Take them out first. Nothing was removed." };
      }
      if (rows.length > 0) {
        const ids = rows.map((b) => b.id);
        await deleteFromHunt(tx, huntId, ids);
        await noteHuntEdit(tx, ids, huntEditText({ from: hunt.name }));
      }
      await tx.delete(hunts).where(eq(hunts.id, huntId));
      return { ok: true };
    });
  } catch (err) {
    console.error("removeHunt failed", err);
    return { error: "Couldn't remove the hunt. Nothing was removed. Please try again." };
  }
  refresh();
  return result;
}

/** Puts the ticked batches in a hunt, all or nothing, at any stage. A second strain asks once. */
export async function addToHunt(formData: FormData): Promise<HuntBatchesState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  return changeHunt(formData, "add");
}

/** Takes the ticked batches out of a hunt, all or nothing. */
export async function takeOutOfHunt(formData: FormData): Promise<HuntBatchesState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  return changeHunt(formData, "takeOut");
}

/** Marks the ticked batches as the hunt's controls, and every other one in it as not. */
export async function setControls(formData: FormData): Promise<HuntBatchesState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  return changeHunt(formData, "controls");
}

/** Stops asking a weekly question, for one batch or the whole hunt, or asks it again (T310). */
export async function skipQuestion(formData: FormData): Promise<HuntState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const huntId = String(formData.get("huntId") ?? "").toLowerCase();
  const batchId = String(formData.get("batchId") ?? "").toLowerCase();
  const question = formData.get("question");
  if (!UUID.test(huntId)) return { error: GONE };
  if (batchId && !UUID.test(batchId)) return { error: "Unknown batch." };
  if (!isQuestion(question)) return { error: "Unknown question." };

  try {
    // Out first, so a second tap never lists it twice.
    const change = (column: typeof hunts.skipped | typeof huntBatches.skipped) => ({
      skipped:
        formData.get("isSkipped") === "on"
          ? sql`array_append(array_remove(${column}, ${question}), ${question})`
          : sql`array_remove(${column}, ${question})`,
    });
    const saved = batchId
      ? await db
          .update(huntBatches)
          .set(change(huntBatches.skipped))
          .where(and(eq(huntBatches.huntId, huntId), eq(huntBatches.batchId, batchId)))
          .returning({ id: huntBatches.huntId })
      : await db.update(hunts).set(change(hunts.skipped)).where(eq(hunts.id, huntId)).returning({ id: hunts.id });
    if (saved.length === 0) return { error: batchId ? "That batch isn't in this hunt any more." : GONE };
  } catch (err) {
    console.error("skipQuestion failed", err);
    return { error: "Couldn't save. Nothing was changed. Please try again." };
  }
  refresh();
  return { ok: true };
}

async function changeHunt(formData: FormData, change: "add" | "takeOut" | "controls"): Promise<HuntBatchesState> {
  // TODO: check the logged-in user once logins exist.
  const huntId = String(formData.get("huntId") ?? "").toLowerCase();
  const batchIds = [...new Set(formData.getAll("batchId").map((id) => String(id).toLowerCase()))].sort();
  if (!UUID.test(huntId)) return { error: GONE };
  if (batchIds.length === 0 && change !== "controls") return { error: "Tick at least one batch." };
  if (!batchIds.every((id) => UUID.test(id))) return { error: "Unknown batch." };

  let result: HuntBatchesState;
  try {
    result = await db.transaction(async (tx): Promise<HuntBatchesState> => {
      const hunt = await lockHunt(tx, huntId);
      if (!hunt) return { error: GONE };
      const members = await tx.select().from(huntBatches).where(eq(huntBatches.huntId, huntId));
      const isMember = (id: string) => members.some((m) => m.batchId === id);
      const ids = change === "controls" ? [...new Set([...batchIds, ...members.map((m) => m.batchId)])].sort() : batchIds;
      if (ids.length === 0) return { changed: 0 };
      const rows = await tx
        .select({ id: batches.id, splitEventId: batches.splitEventId, phenoId: batches.phenoId })
        .from(batches)
        .where(inArray(batches.id, ids))
        .orderBy(asc(batches.id))
        .for("update");
      if (rows.length !== ids.length) return { error: "One of the batches doesn't exist. Nothing was saved." };
      const names = await batchNames(tx, ids);
      const { splitUp, undone } = await sortBySplit(tx, rows);
      for (const id of batchIds) {
        if (undone.has(id)) return { error: `Nothing was saved. ${names.get(id)}: the split that made it was undone.` };
        if (splitUp.has(id)) {
          return { error: `Nothing was saved. ${names.get(id)}: it was split. Pick the batches it was split into.` };
        }
      }

      if (change === "controls") {
        const gone = batchIds.find((id) => !isMember(id));
        if (gone) return { error: `Nothing was saved. ${names.get(gone)}: it isn't in this hunt any more.` };
        const changed = members.filter(
          (m) => !splitUp.has(m.batchId) && !undone.has(m.batchId) && m.isControl !== batchIds.includes(m.batchId),
        );
        for (const isControl of [true, false]) {
          const some = changed.filter((m) => m.isControl !== isControl).map((m) => m.batchId);
          if (some.length === 0) continue;
          await tx
            .update(huntBatches)
            .set({ isControl })
            .where(and(eq(huntBatches.huntId, huntId), inArray(huntBatches.batchId, some)));
          await noteHuntEdit(tx, some, controlEditText(hunt.name, isControl));
        }
        return { changed: changed.length };
      }

      // Done already, by a second tap or on another phone, so it isn't logged twice.
      const changed = batchIds.filter((id) => (change === "add") !== isMember(id));
      if (changed.length === 0) return { changed: 0 };
      if (change === "takeOut") {
        await deleteFromHunt(tx, huntId, changed);
        await noteHuntEdit(tx, changed, huntEditText({ from: hunt.name }));
        return { changed: changed.length };
      }
      const strainRows = await tx
        .selectDistinct({ id: phenos.strainId })
        .from(phenos)
        .where(inArray(phenos.id, rows.map((b) => b.phenoId)));
      const question = await strainQuestion(tx, huntId, strainRows.map((s) => s.id));
      if (question && question !== String(formData.get("acceptedStrains") ?? "")) return { question };
      await joinHunt(tx, hunt, changed);
      return { changed: changed.length };
    });
  } catch (err) {
    // Returned instead of thrown so the ticks stay.
    console.error("changeHunt failed", err);
    return { error: "Couldn't save. Nothing was changed. Please try again." };
  }
  // Also after a refusal, since the page was out of date. Not for a question: nothing changed.
  if (!result.question) refresh();
  return result;
}

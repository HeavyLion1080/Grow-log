"use server";

import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { and, asc, eq, inArray } from "drizzle-orm";
import { isOrigin } from "@/db/origins";
import { batches, phenos, strains } from "@/db/schema";
import { batchStatus } from "../batches/batch-status";
import { changeFlowerEvents, flowerWarning } from "../batches/flower-event";
import {
  batchNames,
  readActiveEvents,
  replaceInBatches,
  type Replacement,
  type Transaction,
} from "../batches/saved-events";
import { byName } from "../batches/short-list";
import { readKeeperChanges } from "./keepers";
import { MAX_PHENOS_PER_ADD, phenoRange } from "./pheno-range";
import { strainValues } from "./strain-values";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CreateStrainState = { error?: string; ok?: boolean };

/** Reads and checks the fields that adding and editing a strain have in common. */
function readStrainFields(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const breeder = String(formData.get("breeder") ?? "").trim();
  const cross = String(formData.get("cross") ?? "").trim() || null;
  const origin = formData.get("origin");
  const isAutoflower = formData.get("isAutoflower") === "on";

  if (!name) return { error: "Strain name is required." };
  if (!breeder) return { error: "Breeder is required." };
  if (!isOrigin(origin)) return { error: "Pick seed or clone." };
  return { name, breeder, cross, origin, isAutoflower };
}

export async function createStrain(
  _prev: CreateStrainState,
  formData: FormData,
): Promise<CreateStrainState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const fields = readStrainFields(formData);
  if (fields.error !== undefined) return { error: fields.error };
  const { name, breeder } = fields;

  // One number input per pheno row; checked keeper boxes send their row index.
  const keeperRows = new Set(formData.getAll("pheno_keeper").map(String));
  const rows = formData.getAll("pheno_number").map((value, i) => ({
    raw: String(value).trim(),
    isKeeper: keeperRows.has(String(i)),
  }));

  const phenoRows: { number: number; isKeeper: boolean }[] = [];
  for (const { raw, isKeeper } of rows) {
    if (!raw) continue; // blank rows are ignored
    const number = Number(raw);
    if (!Number.isInteger(number) || number < 1) {
      return { error: `Pheno number "${raw}" must be a whole number of 1 or more.` };
    }
    if (phenoRows.some((p) => p.number === number)) {
      return { error: `Pheno #${number} is listed twice.` };
    }
    phenoRows.push({ number, isKeeper });
  }
  if (phenoRows.length > MAX_PHENOS_PER_ADD) {
    return { error: `You can add up to ${MAX_PHENOS_PER_ADD} phenos at a time.` };
  }

  const strainId = crypto.randomUUID();

  try {
    await db.transaction(async (tx) => {
      await tx.insert(strains).values({ id: strainId, ...fields });
      if (phenoRows.length > 0) {
        await tx
          .insert(phenos)
          .values(phenoRows.map((p) => ({ id: crypto.randomUUID(), strainId, ...p })));
      }
    });
  } catch (err) {
    if (isUniqueViolation(err, "strains_name_breeder_unique")) {
      return { error: `"${name}" from ${breeder} already exists.` };
    }
    throw err;
  }

  refresh();
  return { ok: true };
}

export type UpdateStrainState = {
  error?: string;
  ok?: boolean;
  /** Not saved: these batches' flower events would change. Send it back as acceptedWarning to save. */
  warning?: string;
  affected?: { id: string; name: string }[];
};

/**
 * Locks every batch of a strain, in ID order like the other actions, and returns their IDs. Looks
 * again until there are none new, since a split it waited for can have made more.
 */
async function lockStrainBatches(tx: Transaction, strainId: string): Promise<string[]> {
  let ids: string[] = [];
  for (;;) {
    const rows = await tx
      .select({ id: batches.id })
      .from(batches)
      .innerJoin(phenos, eq(batches.phenoId, phenos.id))
      .where(eq(phenos.strainId, strainId))
      .orderBy(asc(batches.id))
      // Not the phenos: a split needs its pheno while it holds its batch.
      .for("update", { of: batches });
    if (rows.length === ids.length) return ids;
    ids = rows.map((b) => b.id);
  }
}

/**
 * Changes a strain. If its autoflower checkbox changes, flips on its batches become "Started
 * flowering" on the same date, or the other way round, all or nothing. Asks first if there are any.
 */
export async function updateStrain(formData: FormData): Promise<UpdateStrainState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const strainId = String(formData.get("strainId") ?? "");
  if (!UUID.test(strainId)) return { error: "Unknown strain." };
  const opened = String(formData.get("opened") ?? "");
  const acceptedWarning = String(formData.get("acceptedWarning") ?? "");
  const fields = readStrainFields(formData);
  if (fields.error !== undefined) return { error: fields.error };
  const { name, breeder, isAutoflower } = fields;

  let result: UpdateStrainState & { isStale?: boolean };
  try {
    result = await db.transaction(async (tx): Promise<typeof result> => {
      // Locked before its batches. Anything else that locks both has to do the same.
      const [strain] = await tx
        .select()
        .from(strains)
        .where(eq(strains.id, strainId))
        .for("update");
      if (!strain) return { error: "That strain doesn't exist." };
      // Otherwise fixing a typo in an old form would put its other old values back too.
      if (strainValues(strain) !== opened) {
        return {
          error:
            "This strain was changed after you opened this form. Nothing was saved. Cancel, then edit it again.",
          isStale: true,
        };
      }

      const changes: Replacement[][] = [];
      if (isAutoflower !== strain.isAutoflower) {
        const batchIds = await lockStrainBatches(tx, strainId);
        // Read after the locks, so a flip this one waited for is counted.
        const active = batchIds.length > 0 ? await readActiveEvents(tx, ...batchIds) : [];
        const affected: string[] = [];
        let archived = 0;
        let split = 0;
        for (const id of batchIds) {
          const own = active.filter((e) => e.batchId === id);
          const changed = changeFlowerEvents(own, isAutoflower);
          if (changed.length === 0) continue;
          changes.push(changed);
          affected.push(id);
          if (batchStatus(0, own).stage === "Archived") archived++;
          if (own.some((e) => e.type === "split")) split++;
        }
        if (affected.length > 0) {
          // Returning saves whatever was written, so this has to come before any change.
          const warning = flowerWarning(isAutoflower, { count: affected.length, archived, split });
          if (warning !== acceptedWarning) {
            const names = await batchNames(tx, affected);
            return {
              warning,
              affected: affected.map((id) => ({ id, name: names.get(id) ?? "" })).sort(byName),
            };
          }
        }
      }

      await tx
        .update(strains)
        .set({
          name,
          breeder,
          cross: fields.cross,
          origin: fields.origin,
          isAutoflower,
        })
        .where(eq(strains.id, strainId));
      await replaceInBatches(tx, changes);
      return { ok: true };
    });
  } catch (err) {
    if (isUniqueViolation(err, "strains_name_breeder_unique")) {
      return { error: `"${name}" from ${breeder} already exists.` };
    }
    // Returned instead of thrown so the form keeps what was typed.
    console.error("updateStrain failed", err);
    return { error: "Couldn't save the strain. Nothing was changed. Please try again." };
  }

  if (result.ok || result.isStale) refresh();
  return result;
}

export type AddPhenosState = { error?: string; added?: string };

/** Adds a run of phenos (e.g. a second seed pack) to an existing strain. */
export async function addPhenos(
  _prev: AddPhenosState,
  formData: FormData,
): Promise<AddPhenosState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const strainId = String(formData.get("strainId") ?? "");
  if (!UUID.test(strainId)) return { error: "Unknown strain." };
  const numbers = phenoRange(Number(formData.get("start")), Number(formData.get("count")));
  if (typeof numbers === "string") return { error: numbers };

  const taken = await db
    .select({ number: phenos.number })
    .from(phenos)
    .where(and(eq(phenos.strainId, strainId), inArray(phenos.number, numbers)))
    .orderBy(phenos.number);
  if (taken.length > 0) {
    const list = taken.map((p) => `#${p.number}`).join(", ");
    return { error: `${list} already ${taken.length === 1 ? "exists" : "exist"}. Nothing was added.` };
  }

  try {
    await db
      .insert(phenos)
      .values(numbers.map((number) => ({ id: crypto.randomUUID(), strainId, number })));
  } catch (err) {
    if (isUniqueViolation(err, "phenos_strain_id_number_unique")) {
      return { error: "Some of those pheno numbers already exist. Nothing was added." };
    }
    throw err;
  }

  refresh();
  const first = numbers[0];
  const last = numbers[numbers.length - 1];
  return { added: first === last ? `Added #${first}.` : `Added #${first}–#${last}.` };
}

export type UpdateKeepersState = { error?: string; ok?: boolean };

/**
 * Marks and unmarks a strain's phenos as keepers, all or nothing. Not an event: events belong to a
 * batch, and a keeper is about the pheno. Only the boxes the grower changed are sent.
 */
export async function updateKeepers(formData: FormData): Promise<UpdateKeepersState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const strainId = String(formData.get("strainId") ?? "");
  if (!UUID.test(strainId)) return { error: "Unknown strain." };
  const changes = readKeeperChanges(
    formData.getAll("mark").map(String),
    formData.getAll("unmark").map(String),
  );
  if (typeof changes === "string") return { error: changes };
  const { mark, unmark } = changes;

  let result: UpdateKeepersState;
  try {
    result = await db.transaction(async (tx): Promise<UpdateKeepersState> => {
      // In ID order, so two saves changing the same phenos can't wait on each other.
      const locked = await tx
        .select({ id: phenos.id })
        .from(phenos)
        .where(and(eq(phenos.strainId, strainId), inArray(phenos.id, [...mark, ...unmark])))
        .orderBy(asc(phenos.id))
        .for("no key update");
      if (locked.length !== mark.length + unmark.length) {
        return { error: "Some of those phenos don't belong to this strain. Nothing was saved." };
      }
      if (mark.length > 0) {
        await tx.update(phenos).set({ isKeeper: true }).where(inArray(phenos.id, mark));
      }
      if (unmark.length > 0) {
        await tx.update(phenos).set({ isKeeper: false }).where(inArray(phenos.id, unmark));
      }
      return { ok: true };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps its ticks.
    console.error("updateKeepers failed", err);
    return { error: "Couldn't save the keepers. Nothing was changed. Please try again." };
  }

  if (result.ok) refresh();
  return result;
}

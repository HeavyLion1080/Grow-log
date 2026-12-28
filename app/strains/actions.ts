"use server";

import { fathersAmong } from "../breeding/save-breeding";
import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import type { Origin } from "@/db/origins";
import { isPhenoSex } from "@/db/pheno-sex";
import { and, asc, eq, inArray } from "drizzle-orm";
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
import { nextPhenoNumber, phenoNumbering } from "../batches/pop-numbers";
import { byName } from "../batches/short-list";
import { loadSownPhenos } from "../batches/sown-phenos";
import { loadDecisions, saveDecisions } from "../phenos/decision-data";
import { DROP_REASONS } from "@/db/pheno-decisions";
import { phenoStatus, readDecisionChanges, readReason } from "../phenos/pheno-status";
import { cutWarning, readMarkChanges, sownCutError } from "./pheno-marks";
import { insertStrain } from "./new-strain";
import { loadPhenoEdits } from "./pheno-edits";
import { farWarning, numberList, phenoNumbers, takenError } from "./pheno-range";
import { blockedError, editQuestion, phenoBlocker } from "./pheno-use";
import { checkCutPheno, checkStrainFields } from "./strain-checks";
import { strainValues } from "./strain-values";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CreateStrainState = {
  error?: string;
  ok?: boolean;
  /** The strain just added, for "Make batches from this strain" (T180), or a cut's pheno (T215). */
  added?: { id: string; origin: Origin; cutPhenoId?: string };
};

/** Reads and checks the fields that adding and editing a strain have in common. */
function readStrainFields(formData: FormData) {
  return checkStrainFields({
    name: String(formData.get("name") ?? ""),
    breeder: String(formData.get("breeder") ?? ""),
    cross: String(formData.get("cross") ?? ""),
    origin: formData.get("origin"),
    isAutoflower: formData.get("isAutoflower") === "on",
    nicknames: String(formData.get("nicknames") ?? ""),
    flowerTime: String(formData.get("flowerTime") ?? ""),
  });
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

  // One number for a cut (T204); a checked keeper box sends its row index.
  const keeperRows = new Set(formData.getAll("pheno_keeper").map(String));
  // A seed strain gets its phenos from Pop seeds (T180), so the form sends none. Ignored if sent.
  const isSeed = fields.origin === "seed";
  const rows = formData.getAll("pheno_number").map((value, i) => ({
    raw: String(value).trim(),
    isKeeper: keeperRows.has(String(i)),
  }));

  const checked = isSeed ? { phenoRows: [] } : checkCutPheno(rows);
  if (checked.error !== undefined) return { error: checked.error };

  const id = crypto.randomUUID();
  let cutPhenoId: string | undefined;
  try {
    const saved = await db.transaction((tx) =>
      insertStrain(tx, { id, ...fields }, checked.phenoRows),
    );
    // One for a cut (T204), none for a seed strain.
    [cutPhenoId] = saved.values();
  } catch (err) {
    if (isUniqueViolation(err, "strains_name_breeder_unique")) {
      return {
        error: `"${name}" from ${breeder} already exists. To add another cut of it, use Add or remove phenos on its card.`,
      };
    }
    // Returned instead of thrown so the form keeps what was typed.
    console.error("createStrain failed", err);
    return { error: "Couldn't save the strain. Nothing was added. Please try again." };
  }

  refresh();
  return { ok: true, added: { id, origin: fields.origin, cutPhenoId } };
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
          nicknames: fields.nicknames,
          flowerDaysMin: fields.flowerDaysMin,
          flowerDaysMax: fields.flowerDaysMax,
          flowerDaysFromSeed: fields.flowerDaysFromSeed,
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

/** `warning`: not saved, a number is far past the next one. Send it back as acceptedWarning to save. */
export type AddPhenosState = {
  error?: string;
  added?: string;
  warning?: string;
  /** The new pheno, if it's one cut: its clones are likely logged next (T218). */
  cutPhenoId?: string;
};

/**
 * Adds phenos to an existing strain, as a range (a second seed pack) or a list (cuts that come
 * with their own numbers, T92). A number the strain already has is refused: it's another plant.
 * Ones ticked as cuts are skipped by seed pops, instead of moving them up (T216).
 */
export async function addPhenos(
  _prev: AddPhenosState,
  formData: FormData,
): Promise<AddPhenosState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const strainId = String(formData.get("strainId") ?? "");
  if (!UUID.test(strainId)) return { error: "Unknown strain." };
  const numbers = phenoNumbers(String(formData.get("numbers") ?? ""));
  if (typeof numbers === "string") return { error: numbers };
  const isCut = formData.get("isCut") === "on";
  // Optional (T124). Nothing to archive yet: a new pheno has no batch.
  const sent = formData.get("sex");
  const sex = isPhenoSex(sent) ? sent : null;
  const acceptedWarning = String(formData.get("acceptedWarning") ?? "");

  let result: AddPhenosState;
  try {
    result = await db.transaction(async (tx): Promise<AddPhenosState> => {
      // Like Pop seeds, so the two can't pick the same number at once.
      const [strain] = await tx
        .select({ name: strains.name, origin: strains.origin })
        .from(strains)
        .where(eq(strains.id, strainId))
        .for("update");
      if (!strain) return { error: "That strain doesn't exist." };
      const strainPhenos = await tx
        .select({ id: phenos.id, number: phenos.number, isCut: phenos.isCut })
        .from(phenos)
        .where(eq(phenos.strainId, strainId));
      const have = new Set(strainPhenos.map((p) => p.number));
      const taken = numbers.filter((n) => have.has(n));
      if (taken.length > 0) return { error: takenError(strain.name, taken) };
      // A cut's number doesn't move the strain's pops (T206), so it can be any number.
      const isFromCut = strain.origin === "clone";
      if (!isFromCut && !isCut) {
        const next = nextPhenoNumber(
          phenoNumbering(strain.origin, strainPhenos, await loadSownPhenos(tx, strainId)),
        );
        // No next one means #9999 is taken, so nothing is past it.
        const warning = next === undefined ? undefined : farWarning(numbers, next);
        if (warning && warning !== acceptedWarning) return { warning };
      }

      const ids = numbers.map(() => crypto.randomUUID());
      await tx
        .insert(phenos)
        .values(
          numbers.map((number, i) => ({
            id: ids[i],
            strainId,
            number,
            // On a strain from a cut they all are, so there's nothing to mark.
            isCut: isCut && !isFromCut,
            sex,
          })),
        );
      const asCuts = isCut && !isFromCut ? (numbers.length === 1 ? " as a cut" : " as cuts") : "";
      return {
        added: `Added ${numberList(numbers)}${asCuts}.`,
        cutPhenoId: numbers.length === 1 && (isFromCut || isCut) ? ids[0] : undefined,
      };
    });
  } catch (err) {
    if (isUniqueViolation(err, "phenos_strain_id_number_unique")) {
      return { error: "Some of those pheno numbers already exist. Nothing was added." };
    }
    // Returned instead of thrown so the form keeps what was typed.
    console.error("addPhenos failed", err);
    return { error: "Couldn't save the phenos. Nothing was added. Please try again." };
  }

  if (result.added) refresh();
  return result;
}

/** `question`: not removed, a batch was edited away from one. Send it back as acceptedWarning. */
export type RemovePhenosState = { error?: string; removed?: string; question?: string };

/**
 * Removes phenos that never had a plant (T159), e.g. a typo like #1700 that every later pop would
 * go on after. All or nothing. Removing a number no plant ever had isn't reusing it (T92). If a
 * batch was saved on one and edited to another pheno since, it asks first (T203).
 */
export async function removePhenos(formData: FormData): Promise<RemovePhenosState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const strainId = String(formData.get("strainId") ?? "");
  if (!UUID.test(strainId)) return { error: "Unknown strain." };
  const ids = [...new Set(formData.getAll("phenoId").map((id) => String(id).toLowerCase()))];
  if (ids.length === 0) return { error: "Tick a pheno to remove." };
  if (!ids.every((id) => UUID.test(id))) return { error: "Unknown pheno." };
  const acceptedWarning = String(formData.get("acceptedWarning") ?? "");

  let result: RemovePhenosState;
  try {
    result = await db.transaction(async (tx): Promise<RemovePhenosState> => {
      // Everything that adds a batch, a pop or an edit locks the strain first too.
      const [strain] = await tx
        .select({ name: strains.name, origin: strains.origin })
        .from(strains)
        .where(eq(strains.id, strainId))
        .for("update");
      if (!strain) return { error: "That strain doesn't exist." };
      const found = await tx
        .select({ id: phenos.id, number: phenos.number, isKeeper: phenos.isKeeper })
        .from(phenos)
        .where(and(eq(phenos.strainId, strainId), inArray(phenos.id, ids)))
        .orderBy(asc(phenos.id))
        .for("update");
      if (found.length !== ids.length) {
        return { error: "Some of those phenos aren't on this strain any more. Nothing was removed." };
      }

      // Read after the locks. Any batch counts, also an archived one or one from an undone split.
      const withBatch = new Set(
        (
          await tx
            .selectDistinct({ phenoId: batches.phenoId })
            .from(batches)
            .where(inArray(batches.phenoId, ids))
        ).map((b) => b.phenoId),
      );
      const decided = await loadDecisions(tx, ids);
      const blocked = found.flatMap((p) => {
        const isCandidate = phenoStatus(p.isKeeper, decided.get(p.id)?.latest) === "candidate";
        const blocker = phenoBlocker({ ...p, isCandidate, hasBatch: withBatch.has(p.id) });
        return blocker ? [{ number: p.number, blocker }] : [];
      });
      if (blocked.length > 0) return { error: blockedError(blocked) };
      const fathers = await fathersAmong(tx, ids);
      if (fathers.length > 0) return { error: `${fathers.map((n) => `#${n}`).join(", ")} is the father of a cross. Change that on the Breeding page first. Nothing was removed.` };
      const question = editQuestion(
        strain.name,
        found.map((p) => p.number),
        await loadPhenoEdits(tx),
      );
      if (question && question !== acceptedWarning) return { question };

      await tx.delete(phenos).where(inArray(phenos.id, ids));
      const left = await tx
        .select({ id: phenos.id, number: phenos.number, isCut: phenos.isCut })
        .from(phenos)
        .where(eq(phenos.strainId, strainId));
      const next = nextPhenoNumber(
        phenoNumbering(strain.origin, left, await loadSownPhenos(tx, strainId)),
      );
      return {
        removed: `Removed ${numberList(found.map((p) => p.number))}.${next === undefined ? "" : ` The next new number is #${next}.`}`,
      };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps its ticks.
    console.error("removePhenos failed", err);
    return { error: "Couldn't remove the phenos. Nothing was removed. Please try again." };
  }

  // Also after an error: a pheno may have got a batch on another device.
  refresh();
  return result;
}

/** `warning`: not saved, pops would go back to lower numbers. Send it back as acceptedWarning. */
export type UpdatePhenoMarksState = { error?: string; ok?: boolean; warning?: string };

/**
 * Marks and unmarks a strain's phenos as keepers and candidates (T72), and as cuts that pops skip
 * (T216), all or nothing. Those dropped in one save get the same reason (T71), but for the ones with their own (T256).
 * Not an event: events belong to a batch, and these are about the pheno. Only the boxes the grower
 * changed are sent.
 */
export async function updatePhenoMarks(formData: FormData): Promise<UpdatePhenoMarksState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const strainId = String(formData.get("strainId") ?? "");
  if (!UUID.test(strainId)) return { error: "Unknown strain." };
  const sent = (name: string) => formData.getAll(name).map(String);
  const changes = readDecisionChanges(sent("decide"));
  if (typeof changes === "string") return { error: changes };
  const cuts = readMarkChanges(sent("markCut"), sent("unmarkCut"));
  if (typeof cuts === "string") return { error: cuts };
  const ids = [...new Set([...changes.map((c) => c.id), ...cuts.mark, ...cuts.unmark])];
  if (ids.length === 0) return { error: "Nothing was changed." };
  const dropped = readReason("dropped", String(formData.get("detail") ?? ""), String(formData.get("detailText") ?? ""));
  if (dropped.error !== undefined) return { error: dropped.error };
  const ownReason = (id: string) => DROP_REASONS.find((r) => r === formData.get(`reason-${id}`));
  const acceptedWarning = String(formData.get("acceptedWarning") ?? "");

  let result: UpdatePhenoMarksState & { isStale?: boolean };
  try {
    result = await db.transaction(async (tx): Promise<UpdatePhenoMarksState & { isStale?: boolean }> => {
      // Like Pop seeds, since a cut's mark changes the next pop's numbers.
      const [strain] = await tx
        .select({ origin: strains.origin })
        .from(strains)
        .where(eq(strains.id, strainId))
        .for("update");
      if (!strain) return { error: "That strain doesn't exist." };
      // In ID order, so two saves changing the same phenos can't wait on each other.
      const locked = await tx
        .select({ id: phenos.id, number: phenos.number, isKeeper: phenos.isKeeper })
        .from(phenos)
        .where(and(eq(phenos.strainId, strainId), inArray(phenos.id, ids)))
        .orderBy(asc(phenos.id))
        .for("no key update");
      if (locked.length !== ids.length) {
        return { error: "Some of those phenos don't belong to this strain. Nothing was saved." };
      }
      // One changed on another device since the form opened would be overwritten, e.g. a new keeper dropped.
      const decided = await loadDecisions(tx, ids);
      const stale = locked.filter((p) => {
        const change = changes.find((c) => c.id === p.id);
        return change && change.was !== phenoStatus(p.isKeeper, decided.get(p.id)?.latest);
      });
      if (stale.length > 0) {
        return {
          error: `${numberList(stale.map((p) => p.number))} changed since this form opened, maybe on another device. Nothing was saved. Close it and open it again.`,
          isStale: true,
        };
      }
      if (cuts.mark.length > 0) {
        if (strain.origin === "clone") {
          return {
            error:
              "This strain came from a cut now, so its cuts are skipped without marking them. Nothing was saved.",
          };
        }
        const sown = await loadSownPhenos(tx, strainId);
        const fromSeed = locked.filter((p) => cuts.mark.includes(p.id) && sown.has(p.id));
        if (fromSeed.length > 0) return { error: sownCutError(fromSeed.map((p) => p.number)) };

        const all = await tx
          .select({ id: phenos.id, number: phenos.number, isCut: phenos.isCut })
          .from(phenos)
          .where(eq(phenos.strainId, strainId));
        const changed = all.map((p) => ({
          ...p,
          isCut: cuts.mark.includes(p.id) || (p.isCut && !cuts.unmark.includes(p.id)),
        }));
        const warning = cutWarning(
          locked.filter((p) => cuts.mark.includes(p.id)).map((p) => p.number),
          nextPhenoNumber(phenoNumbering(strain.origin, all, sown)),
          nextPhenoNumber(phenoNumbering(strain.origin, changed, sown)),
        );
        if (warning && warning !== acceptedWarning) return { warning };
      }

      await saveDecisions(
        tx,
        changes.map(({ id: phenoId, now: decision }) => ({
          phenoId,
          decision,
          reason: decision === "dropped" ? (ownReason(phenoId) ?? dropped.reason) : null,
          notes: null,
        })),
      );
      const setCut = async (changed: string[], isCut: boolean) => {
        if (changed.length > 0) await tx.update(phenos).set({ isCut }).where(inArray(phenos.id, changed));
      };
      await setCut(cuts.mark, true);
      await setCut(cuts.unmark, false);
      return { ok: true };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps its ticks.
    console.error("updatePhenoMarks failed", err);
    return { error: "Couldn't save the keepers and cuts. Nothing was changed. Please try again." };
  }

  if (result.ok || result.isStale) refresh();
  return result;
}

"use server";

import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { batches, DEFAULT_USER_ID, events, phenos, strains } from "@/db/schema";
import { BATCH_NO_LONGER_AUTOFLOWER, BATCH_NOW_AUTOFLOWER } from "./app-reasons";
import { clonesOf, motherError, readMother } from "./mother-check";
import { batchValues, editText, editWarning, originalCounts, phenoNames } from "./batch-edit";
import { batchStatus } from "./batch-status";
import { changeFlowerEvents, flowerWarning } from "./flower-event";
import { MAX_NOTES_LENGTH, MAX_PLANT_COUNT } from "./limits";
import { nextPhenoNumber, numberList, phenoNumbering } from "./pop-numbers";
import { isPopsPheno } from "./pop-own";
import { movedNumbers, moveQuestion, numberChange } from "./pop-move";
import { loadSownPhenos } from "./sown-phenos";
import {
  batchNames,
  findSplit,
  lockPhenoBatches,
  lockStrainsOf,
  readActiveEvents,
  replaceInBatches,
  type ActiveEvent,
  type Transaction,
} from "./saved-events";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type UpdateBatchState = {
  error?: string;
  ok?: boolean;
  /** Not saved: other batches or events would change too. Send it back as acceptedWarning to save. */
  warning?: string;
};

type Member = Pick<
  typeof batches.$inferSelect,
  "id" | "phenoId" | "label" | "startingPlantCount" | "isMother" | "splitEventId" | "motherBatchId"
> & {
  originalId?: string;
  /** Its own events that still count, oldest first. */
  own: ActiveEvent[];
};

/**
 * Reads a batch and every other one from the same split: the batches it was split from, the ones
 * split from it, and all the rest in between. Leaves out batches from an undone split, since those
 * don't count. Undefined if the batch itself is one of them, or doesn't exist.
 */
async function readFamily(tx: Transaction, batchId: string): Promise<Member[] | undefined> {
  // Up to the first batch.
  let firstId = batchId;
  for (;;) {
    const [batch] = await tx
      .select({ splitEventId: batches.splitEventId })
      .from(batches)
      .where(eq(batches.id, firstId));
    if (!batch) return undefined;
    if (!batch.splitEventId) break;
    const [split] = await tx
      .select({ batchId: events.batchId })
      .from(events)
      .where(eq(events.id, batch.splitEventId));
    const active = await readActiveEvents(tx, split.batchId);
    if (!(await findSplit(tx, active, batch.splitEventId))) return undefined;
    firstId = split.batchId;
  }

  // Then down again, one round of splits at a time.
  const family: Member[] = [];
  let splits: { id: string; batchId: string }[] = [];
  for (let isFirst = true; isFirst || splits.length > 0; isFirst = false) {
    const found = await tx
      .select({
        id: batches.id,
        phenoId: batches.phenoId,
        label: batches.label,
        startingPlantCount: batches.startingPlantCount,
        isMother: batches.isMother,
        splitEventId: batches.splitEventId,
        motherBatchId: batches.motherBatchId,
      })
      .from(batches)
      .where(
        isFirst
          ? eq(batches.id, firstId)
          : inArray(
              batches.splitEventId,
              splits.map((s) => s.id),
            ),
      )
      .orderBy(asc(batches.label));
    if (found.length === 0) break;
    const active = await readActiveEvents(tx, ...found.map((b) => b.id));
    for (const b of found) {
      family.push({
        ...b,
        originalId: splits.find((s) => s.id === b.splitEventId)?.batchId,
        own: active.filter((e) => e.batchId === b.id),
      });
    }
    splits = active.filter((e) => e.type === "split");
  }
  return family;
}

/**
 * Locks a batch and every other one from the same split, in ID order like the other actions. Looks
 * again until there are none new, since a split it waited for can have made more. `alsoId` is locked
 * along with them, so it keeps to the order.
 */
async function lockFamily(
  tx: Transaction,
  batchId: string,
  alsoId?: string | null,
): Promise<Member[] | undefined> {
  let family = await readFamily(tx, batchId);
  while (family) {
    const locked = family.map((b) => b.id);
    await tx
      .select({ id: batches.id })
      .from(batches)
      .where(inArray(batches.id, alsoId ? [...locked, alsoId] : locked))
      .orderBy(asc(batches.id))
      .for("update");
    // Read again after the locks, so a save this one waited for is counted.
    family = await readFamily(tx, batchId);
    if (family?.every((b) => locked.includes(b.id))) break;
  }
  return family;
}

/** Reads phenos with their strain, and keeps the strains from changing until the save is done. */
async function lockPhenos(tx: Transaction, phenoIds: string[]) {
  await lockStrainsOf(tx, phenoIds);
  return tx
    .select({
      id: phenos.id,
      number: phenos.number,
      strainId: strains.id,
      strain: strains.name,
      breeder: strains.breeder,
      isAutoflower: strains.isAutoflower,
    })
    .from(phenos)
    .innerJoin(strains, eq(phenos.strainId, strains.id))
    .where(inArray(phenos.id, phenoIds));
}

/**
 * Changes a batch's pheno, label, starting plant count and mother tag, all or nothing, and saves
 * an "edited" event that says what changed. Another pheno goes to every batch from the same split,
 * and if its strain is the other kind, flips become "Started flowering" or the other way round. A
 * new count on a batch made by a split also changes the batches it was split from. Asks first if
 * any of that happens.
 */
export async function updateBatch(formData: FormData): Promise<UpdateBatchState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const batchId = String(formData.get("batchId") ?? "").toLowerCase();
  const phenoId = String(formData.get("phenoId") ?? "").toLowerCase();
  const label = String(formData.get("label") ?? "").trim();
  const opened = String(formData.get("opened") ?? "");
  const reason = String(formData.get("notes") ?? "").trim() || null;
  const acceptedWarning = String(formData.get("acceptedWarning") ?? "");
  // The batch it was cut from (T63), or empty if that isn't known.
  const pickedMotherId = String(formData.get("motherBatchId") ?? "").toLowerCase() || null;

  if (!UUID.test(batchId)) return { error: "Unknown batch." };
  if (pickedMotherId && !UUID.test(pickedMotherId)) return { error: "The batch you picked under Cut from doesn't exist." };
  if (!UUID.test(phenoId)) return { error: "Pick a strain and pheno." };
  if (!label) return { error: "Label is required." };
  if (reason && reason.length > MAX_NOTES_LENGTH) {
    return { error: `The reason can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }

  let result: UpdateBatchState & { isStale?: boolean };
  try {
    result = await db.transaction(async (tx): Promise<typeof result> => {
      // Strains are locked before batches, so first read the current pheno without a lock. If it
      // changes before the batch is locked, the check on `opened` below refuses the save.
      const [unlocked] = await tx
        .select({ phenoId: batches.phenoId })
        .from(batches)
        .where(eq(batches.id, batchId));
      if (!unlocked) return { error: "That batch doesn't exist." };
      const found = await lockPhenos(tx, [unlocked.phenoId, phenoId]);
      const oldPheno = found.find((p) => p.id === unlocked.phenoId);
      const newPheno = found.find((p) => p.id === phenoId);
      if (!oldPheno || !newPheno) return { error: "That pheno doesn't exist." };

      const family = await lockFamily(tx, batchId, pickedMotherId);
      const batch = family?.find((b) => b.id === batchId);
      if (!family || !batch) return { error: "The split that made that batch was undone." };
      const isSplit = batch.own.some((e) => e.type === "split");
      // Otherwise fixing a typo in an old form would put its other old values back too.
      // Kept on the first batch only, so everything split from it says the same (T63).
      const { id: firstId, motherBatchId: oldMotherId } = family[0];
      if (
        batch.phenoId !== unlocked.phenoId ||
        batchValues({ ...batch, isSplit, motherBatchId: oldMotherId }) !== opened
      ) {
        return {
          error:
            "This batch was changed or split after you opened this form. Nothing was saved. Cancel, then edit it again.",
          isStale: true,
        };
      }

      // A batch that was split has no plants of its own left, so its form doesn't ask for these.
      const startingPlantCount = isSplit
        ? batch.startingPlantCount
        : Number(formData.get("plantCount"));
      const isMother = isSplit ? batch.isMother : formData.get("isMother") === "on";
      if (
        !Number.isInteger(startingPlantCount) ||
        startingPlantCount < 1 ||
        startingPlantCount > MAX_PLANT_COUNT
      ) {
        return { error: `Starting plants must be a whole number from 1 to ${MAX_PLANT_COUNT}.` };
      }
      const lost = batch.own.reduce((sum, e) => sum + (e.lossCount ?? 0), 0);
      if (startingPlantCount !== batch.startingPlantCount && startingPlantCount < lost) {
        return {
          error: `This batch has ${lost} ${lost === 1 ? "loss" : "losses"} logged, so it can't have started with fewer plants than that. If a loss is wrong, void it with "Fix a mistake" first.`,
        };
      }
      const counts = originalCounts(
        family,
        batchId,
        startingPlantCount - batch.startingPlantCount,
      );
      const tooMany = counts.find((c) => c.to < 1 || c.to > MAX_PLANT_COUNT);
      if (tooMany) {
        return {
          error: `"${tooMany.label}", which this batch was split from, would start with ${tooMany.to} plants. It has to be from 1 to ${MAX_PLANT_COUNT}.`,
        };
      }

      const isNewPheno = phenoId !== batch.phenoId;
      const familyIds = family.map((b) => b.id);
      // Another pheno has other mothers, so it's picked in an edit of its own.
      const motherBatchId = isNewPheno ? oldMotherId : pickedMotherId;
      const isNewMother = motherBatchId !== oldMotherId;
      if (isNewMother && motherBatchId) {
        if (!family[0].own.some((e) => e.type === "cloned")) {
          return { error: "Only a batch that started as clones was cut from another one." };
        }
        const badMother = await motherError(tx, { motherId: motherBatchId, phenoId, ownIds: familyIds });
        if (badMother) return { error: badMother };
      }
      const oldMother = await readMother(tx, oldMotherId);
      // Not shown while the phenos differ, so then it's as if none was picked.
      const oldMotherLabel = oldMother?.phenoId === batch.phenoId ? oldMother.label : undefined;
      const clones = isNewPheno
        ? (await clonesOf(tx, familyIds, batch.phenoId)).filter((c) => !familyIds.includes(c.id))
        : [];
      const others = isNewPheno ? family.filter((b) => b !== batch) : [];
      const cutAlong = isNewMother ? family.filter((b) => b !== batch) : [];
      if (isNewPheno) {
        const existing = await tx
          .select({ label: batches.label })
          .from(batches)
          .where(
            and(
              eq(batches.phenoId, phenoId),
              notInArray(
                batches.id,
                family.map((b) => b.id),
              ),
            ),
          );
        const taken = new Set(existing.map((b) => b.label.toLowerCase()));
        const clash = others.find((b) => taken.has(b.label.toLowerCase()));
        if (clash) {
          return {
            error: `The new pheno already has a batch labeled "${clash.label}". Batches from the same split change along, so change that label on one of the two first.`,
          };
        }
      }

      const flowerChanges = isNewPheno
        ? family
            .map((b) => ({
              batch: b,
              events: changeFlowerEvents(
                b.own,
                newPheno.isAutoflower,
                newPheno.isAutoflower ? BATCH_NOW_AUTOFLOWER : BATCH_NO_LONGER_AUTOFLOWER,
              ),
            }))
            .filter((c) => c.events.length > 0)
        : [];
      const names = phenoNames(oldPheno, newPheno);

      // Returning saves whatever was written, so this has to come before any change.
      const warning = editWarning({
        pheno: isNewPheno ? names.to : undefined,
        alsoChanged: (isNewPheno ? others : cutAlong).map((b) => b.label),
        isCutFromNew: isNewMother,
        flower: {
          isAutoflower: newPheno.isAutoflower,
          count: flowerChanges.length,
          archived: flowerChanges.filter((c) => batchStatus(0, c.batch.own).stage === "Archived")
            .length,
          split: flowerChanges.filter((c) => c.batch.own.some((e) => e.type === "split")).length,
        },
        counts,
        unlinked: isNewPheno ? [...(oldMotherLabel ? [oldMotherLabel] : []), ...clones.map((c) => c.label)] : [],
      });
      if (warning && warning !== acceptedWarning) return { warning };

      const pheno = isNewPheno ? names : undefined;
      const newMother = isNewMother ? await readMother(tx, motherBatchId) : undefined;
      const cutFrom = isNewMother ? { from: oldMotherLabel, to: newMother?.label } : undefined;
      const texts = family.map((b) => {
        if (b === batch) {
          const text = editText(
            {
              pheno,
              label: label !== b.label ? { from: b.label, to: label } : undefined,
              count:
                startingPlantCount !== b.startingPlantCount
                  ? { from: b.startingPlantCount, to: startingPlantCount }
                  : undefined,
              isMother: isMother !== b.isMother ? isMother : undefined,
              cutFrom,
            },
            { reason },
          );
          return { batchId: b.id, text };
        }
        const count = counts.find((c) => c.id === b.id);
        return { batchId: b.id, text: editText({ pheno, count, cutFrom }, { along: label }) };
      });
      const edited = texts.filter((t) => t.text);
      if (edited.length === 0) {
        // Otherwise the form would close as if the reason was saved.
        return reason
          ? { error: "Nothing else was changed, so the reason wasn't saved. To write something down, use a note." }
          : { ok: true };
      }

      // This one first: its old label can be taken on the new pheno when its new one isn't.
      await tx
        .update(batches)
        .set({ phenoId, label, startingPlantCount, isMother })
        .where(eq(batches.id, batchId));
      if (isNewMother) await tx.update(batches).set({ motherBatchId }).where(eq(batches.id, firstId));
      if (others.length > 0) {
        await tx
          .update(batches)
          .set({ phenoId })
          .where(
            inArray(
              batches.id,
              others.map((b) => b.id),
            ),
          );
      }
      for (const { id, to } of counts) {
        await tx.update(batches).set({ startingPlantCount: to }).where(eq(batches.id, id));
      }
      await replaceInBatches(
        tx,
        flowerChanges.map((c) => c.events),
      );
      await tx.insert(events).values(
        edited.map((e) => ({
          id: crypto.randomUUID(),
          type: "edited" as const,
          occurredAt: new Date(),
          batchId: e.batchId,
          userId: DEFAULT_USER_ID,
          notes: e.text,
          // The real clock, not now(), which is from before any wait for the locks above.
          createdAt: sql`clock_timestamp()`,
        })),
      );
      return { ok: true };
    });
  } catch (err) {
    if (isUniqueViolation(err, "batches_pheno_id_label_unique")) {
      return {
        error: `This pheno already has a batch labeled "${label}". Labels from an undone split stay taken.`,
      };
    }
    // Returned instead of thrown so the form keeps what was typed.
    console.error("updateBatch failed", err);
    return { error: "Couldn't save the batch. Nothing was changed. Please try again." };
  }

  if (result.ok || result.isStale) refresh();
  return result;
}

export type LinkClonesState = { error?: string; ok?: boolean };

/**
 * Says of several batches of clones that they were cut from this batch (T272), all or nothing. Only ones
 * that don't say yet what they were cut from: changing one is done with Edit.
 */
export async function linkClones(formData: FormData): Promise<LinkClonesState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const motherId = String(formData.get("motherId") ?? "").toLowerCase();
  const cloneIds = [...new Set(formData.getAll("batchId").map((id) => String(id).toLowerCase()))];
  if (![motherId, ...cloneIds].every((id) => UUID.test(id))) return { error: "Reload the page and try again." };
  if (cloneIds.length === 0) return { error: "Tick at least one batch." };

  let result: LinkClonesState & { isStale?: boolean };
  try {
    result = await db.transaction(async (tx): Promise<typeof result> => {
      const stale = { error: "One of them was changed since this page opened. Nothing was saved. Check them and save again.", isStale: true };
      const [found] = await tx.select({ phenoId: batches.phenoId }).from(batches).where(eq(batches.id, motherId));
      if (!found) return { error: "That batch doesn't exist." };
      await lockStrainsOf(tx, [found.phenoId]);
      // Every batch split from them gets the event too, like with Edit. Locked together, in ID order.
      const read = async () => Promise.all(cloneIds.map(async (id) => (await readFamily(tx, id)) ?? []));
      const lockedIds = [...new Set([motherId, ...(await read()).flat().map((b) => b.id)])];
      await tx.select({ id: batches.id }).from(batches).where(inArray(batches.id, lockedIds)).orderBy(asc(batches.id)).for("update");
      const families = await read();
      const all = families.flat();
      const mother = await readMother(tx, motherId);
      if (
        !mother ||
        !all.every((b) => lockedIds.includes(b.id)) ||
        families.some(([first], i) => first?.id !== cloneIds[i] || first.phenoId !== mother.phenoId || first.motherBatchId || !first.own.some((e) => e.type === "cloned"))
      ) {
        return stale;
      }
      for (const family of families) {
        const bad = await motherError(tx, { motherId, phenoId: mother.phenoId, ownIds: family.map((b) => b.id) });
        if (bad) return { error: `${family[0].label}: ${bad} Nothing was saved.` };
      }
      await tx.update(batches).set({ motherBatchId: motherId }).where(inArray(batches.id, cloneIds));
      await tx.insert(events).values(
        families.flatMap((family) => family.map((b) => [b, family[0]] as const)).map(([b, first]) => ({
          id: crypto.randomUUID(),
          type: "edited" as const,
          occurredAt: new Date(),
          batchId: b.id,
          userId: DEFAULT_USER_ID,
          notes: editText({ cutFrom: { to: mother.label } }, b === first ? {} : { along: first.label }),
          // The real clock, not now(), which is from before any wait for the locks above.
          createdAt: sql`clock_timestamp()`,
        })),
      );
      return { ok: true };
    });
  } catch (err) {
    console.error("linkClones failed", err);
    return { error: "Couldn't save it. Nothing was changed. Please try again." };
  }
  if (result.ok || result.isStale) refresh();
  return result;
}

export type MovePopState = {
  error?: string;
  /** What was changed, to read after saving. */
  done?: string;
  /** The numbers that changed, one per plant, e.g. "#11 → #4". */
  tags?: string[];
  /** Not saved: send it back as acceptedWarning to save. */
  warning?: string;
};

/**
 * Changes a whole seed pop to another strain (T62), all or nothing: the phenos the pop made go to the
 * new strain, so their batches, clones, split batches, sexes and keeper marks follow with every
 * event as it was. Only flips change, if the new strain is the other kind. Always asks first.
 * `batchId` is any batch on one of those phenos, also a clone. With `only` it's that batch's pheno
 * alone, with every batch on it (T268), which works for a cut or an old pop too.
 */
export async function movePop(formData: FormData): Promise<MovePopState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const [batchId, fromId, toId] = ["batchId", "fromStrainId", "toStrainId"].map((n) => String(formData.get(n) ?? "").toLowerCase());
  const reason = String(formData.get("notes") ?? "").trim() || null;
  if (!UUID.test(batchId) || !UUID.test(fromId)) return { error: "Unknown batch." };
  if (!UUID.test(toId)) return { error: "Pick the right strain." };
  const isOnlyPheno = formData.get("only") === "pheno";
  if (fromId === toId) return { error: "That's the strain it has already." };
  if (reason && reason.length > MAX_NOTES_LENGTH) {
    return { error: `The reason can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }

  let result: MovePopState & { isStale?: boolean };
  try {
    result = await db.transaction(async (tx): Promise<typeof result> => {
      // Both strains first, so no pop, new pheno or new batch can use a number meanwhile.
      const bothStrains = await tx.select().from(strains).where(inArray(strains.id, [fromId, toId])).orderBy(asc(strains.id)).for("update");
      const from = bothStrains.find((s) => s.id === fromId);
      const to = bothStrains.find((s) => s.id === toId);
      if (!from || !to) return { error: "That strain doesn't exist." };

      // The pheno's batch from the pop says which pop it was. A clone or split batch has no pop itself.
      const [picked] = await tx
        .select({ strainId: phenos.strainId, phenoId: batches.phenoId })
        .from(batches)
        .innerJoin(phenos, eq(batches.phenoId, phenos.id))
        .where(eq(batches.id, batchId));
      if (!picked) return { error: "That batch doesn't exist." };
      if (picked.strainId !== fromId) {
        return { error: "This batch's strain was changed after you opened this form. Nothing was saved. Cancel, then try again.", isStale: true };
      }
      const [popBatch] = isOnlyPheno ? [] : await tx
        .select({ popId: batches.seedPopId })
        .from(batches)
        .innerJoin(phenos, eq(batches.phenoId, phenos.id))
        .where(and(eq(batches.phenoId, picked.phenoId), isPopsPheno));
      if (!isOnlyPheno && !popBatch?.popId) return { error: "This plant isn't linked to a seed pop. Change its strain with Edit." };
      const popRows = isOnlyPheno ? [{ batchId, phenoId: picked.phenoId, isOwn: true }] : await tx
        .select({ batchId: batches.id, phenoId: phenos.id, isOwn: sql<boolean>`${isPopsPheno} AND ${phenos.strainId} = ${fromId}` })
        .from(batches)
        .innerJoin(phenos, eq(batches.phenoId, phenos.id))
        .where(eq(batches.seedPopId, popBatch!.popId!));
      const phenoIds = [...new Set(popRows.filter((r) => r.isOwn).map((r) => r.phenoId))];
      // Not FOR UPDATE: a split holds its batch while it points a new one to its pheno.
      const moving = await tx.select().from(phenos).where(inArray(phenos.id, phenoIds)).orderBy(asc(phenos.id)).for("no key update");
      const batchIds = await lockPhenoBatches(tx, phenoIds);

      const onNew = await tx.select({ id: phenos.id, number: phenos.number, isCut: phenos.isCut }).from(phenos).where(eq(phenos.strainId, toId));
      const numbers = movedNumbers(
        moving.map((p) => p.number),
        phenoNumbering(to.origin, onNew, await loadSownPhenos(tx, toId)),
      );
      if (typeof numbers === "string") return { error: numbers };
      const staying = await tx.select({ id: phenos.id, number: phenos.number, isCut: phenos.isCut }).from(phenos).where(and(eq(phenos.strainId, fromId), notInArray(phenos.id, phenoIds)));
      const nextOnOld = nextPhenoNumber(phenoNumbering(from.origin, staying, await loadSownPhenos(tx, fromId)));
      const newNumber = new Map(numbers.map((n) => [n.from, n.to]));

      const active = Map.groupBy(await readActiveEvents(tx, ...batchIds), (e) => e.batchId);
      const rows = await tx
        .select({ id: batches.id, label: batches.label, phenoId: batches.phenoId, splitEventId: batches.splitEventId })
        .from(batches)
        .where(inArray(batches.id, batchIds))
        .orderBy(asc(batches.id));
      // A batch from an undone split doesn't count, but its flips change too, like updateStrain does.
      const splits = new Set([...active.values()].flat().filter((e) => e.type === "split").map((e) => e.id));
      const counting = rows.filter((b) => !b.splitEventId || splits.has(b.splitEventId));
      const archived = counting.filter((b) => batchStatus(0, active.get(b.id) ?? []).stage === "Archived");
      const flowerChanges = rows
        .map((b) => ({
          batch: b,
          events: changeFlowerEvents(active.get(b.id) ?? [], to.isAutoflower, to.isAutoflower ? BATCH_NOW_AUTOFLOWER : BATCH_NO_LONGER_AUTOFLOWER),
        }))
        .filter((c) => c.events.length > 0);
      const names = await batchNames(tx, popRows.filter((r) => !r.isOwn).map((r) => r.batchId));

      const question = [
        moveQuestion({
          to: to.name === from.name ? `${to.name} (${to.breeder})` : to.name,
          numbers,
          batchCount: counting.length,
          archivedCount: archived.length,
          nextOnOld,
          left: [...names.values()].sort(),
        }),
        ...(flowerChanges.length > 0
          ? [
              flowerWarning(to.isAutoflower, {
                count: flowerChanges.length,
                archived: flowerChanges.filter((c) => archived.includes(c.batch)).length,
                split: flowerChanges.filter((c) => active.get(c.batch.id)?.some((e) => e.type === "split")).length,
              }),
            ]
          : []),
      ].join(" ");
      // Returning saves whatever was written, so this has to come before any change.
      if (question !== String(formData.get("acceptedWarning") ?? "")) return { warning: question };

      // In one statement. Every new number is free on the new strain, so none can clash halfway.
      const values = sql.join(moving.map((p) => sql`(${p.id}::uuid, ${newNumber.get(p.number)!}::integer)`), sql`, `);
      await tx.execute(sql`UPDATE phenos SET strain_id = ${toId}, number = moved.number, seed_lot_id = NULL FROM (VALUES ${values}) AS moved (id, number) WHERE phenos.id = moved.id`);
      await replaceInBatches(tx, flowerChanges.map((c) => c.events));
      const oldNumber = new Map(moving.map((p) => [p.id, p.number]));
      await tx.insert(events).values(
        counting.map((b) => {
          const number = oldNumber.get(b.phenoId)!;
          const pheno = phenoNames(
            { strainId: fromId, strain: from.name, breeder: from.breeder, number },
            { strainId: toId, strain: to.name, breeder: to.breeder, number: newNumber.get(number)! },
          );
          return {
            id: crypto.randomUUID(),
            type: "edited" as const,
            occurredAt: new Date(),
            batchId: b.id,
            userId: DEFAULT_USER_ID,
            notes: editText({ pheno }, { isWholePop: !isOnlyPheno, isWholePheno: isOnlyPheno, reason: b.id === batchId ? reason : null }),
            // The real clock, not now(), which is from before any wait for the locks above.
            createdAt: sql`clock_timestamp()`,
          };
        }),
      );
      const isSame = numbers.every((n) => n.from === n.to);
      if (isOnlyPheno) return isSame ? { done: `It's ${to.name} #${numbers[0].to} now.` } : { done: `It's ${to.name} now. New number for its tags:`, tags: numbers.map(numberChange) };
      return isSame
        ? { done: `The pop is ${to.name} now, with the same numbers: ${numberList(numbers.map((n) => n.to))}.` }
        : { done: `The pop is ${to.name} now. New numbers for the tags:`, tags: numbers.map(numberChange) };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("movePop failed", err);
    return { error: "Couldn't change the strain. Nothing was changed. Please try again." };
  }

  if (result.done || result.isStale) refresh();
  return result;
}

"use server";

import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { batches, DEFAULT_USER_ID, events, phenos, strains } from "@/db/schema";
import { batchValues, editText, editWarning, originalCounts, phenoNames } from "./batch-edit";
import { batchStatus } from "./batch-status";
import { changeFlowerEvents } from "./flower-event";
import { MAX_NOTES_LENGTH, MAX_PLANT_COUNT } from "./limits";
import {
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
  "id" | "phenoId" | "label" | "startingPlantCount" | "isMother" | "splitEventId"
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
    if (!active.some((e) => e.id === batch.splitEventId)) return undefined;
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
 * again until there are none new, since a split it waited for can have made more.
 */
async function lockFamily(tx: Transaction, batchId: string): Promise<Member[] | undefined> {
  let family = await readFamily(tx, batchId);
  while (family) {
    const locked = family.map((b) => b.id);
    await tx
      .select({ id: batches.id })
      .from(batches)
      .where(inArray(batches.id, locked))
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
    .where(inArray(phenos.id, phenoIds))
    .orderBy(asc(strains.id))
    .for("share", { of: strains });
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

  if (!UUID.test(batchId)) return { error: "Unknown batch." };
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

      const family = await lockFamily(tx, batchId);
      const batch = family?.find((b) => b.id === batchId);
      if (!family || !batch) return { error: "The split that made that batch was undone." };
      const isSplit = batch.own.some((e) => e.type === "split");
      // Otherwise fixing a typo in an old form would put its other old values back too.
      if (batch.phenoId !== unlocked.phenoId || batchValues({ ...batch, isSplit }) !== opened) {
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
      const others = isNewPheno ? family.filter((b) => b !== batch) : [];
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
                newPheno.isAutoflower
                  ? "The batch was changed to an autoflower strain."
                  : "The batch was changed to a strain that isn't an autoflower.",
              ),
            }))
            .filter((c) => c.events.length > 0)
        : [];
      const names = phenoNames(oldPheno, newPheno);

      // Returning saves whatever was written, so this has to come before any change.
      const warning = editWarning({
        pheno: isNewPheno ? names.to : undefined,
        alsoChanged: others.map((b) => b.label),
        flower: {
          isAutoflower: newPheno.isAutoflower,
          count: flowerChanges.length,
          archived: flowerChanges.filter((c) => batchStatus(0, c.batch.own).stage === "Archived")
            .length,
          split: flowerChanges.filter((c) => c.batch.own.some((e) => e.type === "split")).length,
        },
        counts,
      });
      if (warning && warning !== acceptedWarning) return { warning };

      const pheno = isNewPheno ? names : undefined;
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
            },
            { reason },
          );
          return { batchId: b.id, text };
        }
        const count = counts.find((c) => c.id === b.id);
        return { batchId: b.id, text: editText({ pheno, count }, { along: label }) };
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

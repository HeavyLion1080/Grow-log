"use server";

import { refresh } from "next/cache";
import { asc, eq, max, sql } from "drizzle-orm";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { isOrigin } from "@/db/origins";
import { batches, DEFAULT_USER_ID, events, phenos, strains } from "@/db/schema";
import { phenoRange } from "../strains/pheno-range";
import { batchStatus } from "./batch-status";
import { dayIn, pickedTime } from "./event-time";
import { MAX_NOTES_LENGTH, MAX_PLANT_COUNT } from "./limits";

export type CreateBatchState = { error?: string; ok?: boolean };
export type PopSeedsState = { error?: string; added?: string };
export type MoveBatchState = {
  error?: string;
  ok?: boolean;
  /** The move was backdated to before another move, so the current zone didn't change. */
  hasLaterMove?: boolean;
};

/** Saves a batch with its "sown" or "cloned" event and first "moved" events, all or nothing. */
export async function createBatch(formData: FormData): Promise<CreateBatchState> {
  // TODO: check the logged-in user once logins exist.
  const phenoId = String(formData.get("phenoId") ?? "");
  const origin = formData.get("origin");
  const label = String(formData.get("label") ?? "").trim();
  const startingPlantCount = Number(formData.get("plantCount"));
  const isMother = formData.get("isMother") === "on";
  const zoneId = String(formData.get("zoneId") ?? "");
  const { occurredAt, error: dateError } = pickedTime(
    String(formData.get("date") ?? ""),
    String(formData.get("timeZone") ?? ""),
  );

  if (!phenoId) return { error: "Pick a strain and pheno." };
  if (!isOrigin(origin)) return { error: "Pick seed or clone." };
  if (!label) return { error: "Label is required." };
  if (
    !Number.isInteger(startingPlantCount) ||
    startingPlantCount < 1 ||
    startingPlantCount > MAX_PLANT_COUNT
  ) {
    return { error: `Plant count must be a whole number from 1 to ${MAX_PLANT_COUNT}.` };
  }
  if (!zoneId) return { error: "Pick a starting zone." };
  if (dateError !== undefined) return { error: dateError };

  const batchId = crypto.randomUUID();

  try {
    await db.transaction(async (tx) => {
      await tx.insert(batches).values({ id: batchId, phenoId, label, startingPlantCount, isMother });

      // Events sort by occurredAt, then createdAt. The column default, now(), is the same
      // for a whole transaction, so use the real clock and insert "moved" last.
      for (const type of [origin === "seed" ? "sown" : "cloned", "moved"] as const) {
        await tx.insert(events).values({
          id: crypto.randomUUID(),
          type,
          occurredAt,
          batchId,
          userId: DEFAULT_USER_ID,
          zoneId,
          createdAt: sql`clock_timestamp()`,
        });
      }
    });
  } catch (err) {
    if (isUniqueViolation(err, "batches_pheno_id_label_unique")) {
      return { error: `This pheno already has a batch labeled "${label}".` };
    }
    // Returned instead of thrown so the form keeps what was typed.
    console.error("createBatch failed", err);
    return { error: "Couldn't save the batch. Please try again." };
  }

  refresh();
  return { ok: true };
}

/**
 * Pops seeds of one strain: a new pheno and a batch of 1 plant per seed, each with its
 * "sown" and first "moved" events, all or nothing.
 */
export async function popSeeds(formData: FormData): Promise<PopSeedsState> {
  // TODO: check the logged-in user once logins exist.
  const strainId = String(formData.get("strainId") ?? "");
  const count = Number(formData.get("count"));
  const label = String(formData.get("label") ?? "").trim();
  const zoneId = String(formData.get("zoneId") ?? "");
  const { occurredAt, error: dateError } = pickedTime(
    String(formData.get("date") ?? ""),
    String(formData.get("timeZone") ?? ""),
  );

  if (!strainId) return { error: "Pick a strain." };
  if (!label) return { error: "Label is required." };
  if (!zoneId) return { error: "Pick a zone." };
  if (dateError !== undefined) return { error: dateError };

  let result: PopSeedsState;
  try {
    result = await db.transaction(async (tx): Promise<PopSeedsState> => {
      // Lock the strain so two pops sent at once can't pick the same pheno numbers.
      const [strain] = await tx
        .select({ id: strains.id })
        .from(strains)
        .where(eq(strains.id, strainId))
        .for("update");
      if (!strain) return { error: "That strain doesn't exist." };

      // Carry on after the highest number. Gaps stay empty so old numbers aren't reused.
      const [{ highest }] = await tx
        .select({ highest: max(phenos.number) })
        .from(phenos)
        .where(eq(phenos.strainId, strainId));
      const numbers = phenoRange((highest ?? 0) + 1, count);
      if (typeof numbers === "string") return { error: numbers };

      const seeds = numbers.map((number) => ({
        number,
        phenoId: crypto.randomUUID(),
        batchId: crypto.randomUUID(),
      }));
      await tx
        .insert(phenos)
        .values(seeds.map((s) => ({ id: s.phenoId, strainId, number: s.number })));
      await tx.insert(batches).values(
        seeds.map((s) => ({ id: s.batchId, phenoId: s.phenoId, label, startingPlantCount: 1 })),
      );
      // Same as createBatch: use the real clock and insert "moved" last, so it sorts last.
      for (const type of ["sown", "moved"] as const) {
        await tx.insert(events).values(
          seeds.map((s) => ({
            id: crypto.randomUUID(),
            type,
            occurredAt,
            batchId: s.batchId,
            userId: DEFAULT_USER_ID,
            zoneId,
            createdAt: sql`clock_timestamp()`,
          })),
        );
      }

      const first = numbers[0];
      const last = numbers[numbers.length - 1];
      return {
        added: first === last ? `Added pheno #${first}.` : `Added phenos #${first} to #${last}.`,
      };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("popSeeds failed", err);
    return { error: "Couldn't save the seeds. Nothing was added. Please try again." };
  }

  if (result.added) refresh();
  return result;
}

/** Saves a "moved" event. The batch's current zone is worked out from its latest move. */
export async function moveBatch(formData: FormData): Promise<MoveBatchState> {
  // TODO: check the logged-in user once logins exist.
  const batchId = String(formData.get("batchId") ?? "");
  const zoneId = String(formData.get("zoneId") ?? "");
  const day = String(formData.get("date") ?? "");
  const timeZone = String(formData.get("timeZone") ?? "");
  const notes = String(formData.get("notes") ?? "").trim();
  const { occurredAt: pickedAt, error: dateError } = pickedTime(day, timeZone);

  if (!batchId) return { error: "Pick a batch." };
  if (!zoneId) return { error: "Pick a zone." };
  if (dateError !== undefined) return { error: dateError };
  if (notes.length > MAX_NOTES_LENGTH) {
    return { error: `Notes can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }

  let result: MoveBatchState;
  try {
    result = await db.transaction(async (tx): Promise<MoveBatchState> => {
      // Lock the batch so two moves sent at once are checked one after the other.
      const [batch] = await tx
        .select({ startingPlantCount: batches.startingPlantCount })
        .from(batches)
        .where(eq(batches.id, batchId))
        .for("update");
      if (!batch) return { error: "That batch doesn't exist." };

      const logged = await tx
        .select({
          type: events.type,
          zoneId: events.zoneId,
          lossCount: events.lossCount,
          occurredAt: events.occurredAt,
        })
        .from(events)
        .where(eq(events.batchId, batchId))
        .orderBy(asc(events.occurredAt), asc(events.createdAt));

      const start = logged.find((e) => e.type === "sown" || e.type === "cloned");
      if (start && day < dayIn(timeZone, start.occurredAt)) {
        return { error: `The move can't be before the batch was ${start.type}.` };
      }

      // A backdated move has no real time, so put it after everything already logged that
      // day. Otherwise noon could land before a start or move logged that afternoon.
      let occurredAt = pickedAt;
      for (const e of logged) {
        if (e.occurredAt > occurredAt && dayIn(timeZone, e.occurredAt) === day) {
          occurredAt = e.occurredAt;
        }
      }

      const before = logged.filter((e) => e.occurredAt <= occurredAt);
      if (batchStatus(batch.startingPlantCount, before).zoneId === zoneId) {
        return { error: "The batch was already in that zone on that date." };
      }

      await tx.insert(events).values({
        id: crypto.randomUUID(),
        type: "moved",
        occurredAt,
        batchId,
        userId: DEFAULT_USER_ID,
        zoneId,
        notes: notes || null,
        // The real clock, not now(), which is from before any wait for the lock above.
        createdAt: sql`clock_timestamp()`,
      });

      return {
        ok: true,
        hasLaterMove: logged.some((e) => e.type === "moved" && e.occurredAt > occurredAt),
      };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("moveBatch failed", err);
    return { error: "Couldn't save the move. Please try again." };
  }

  if (result.ok) refresh();
  return result;
}

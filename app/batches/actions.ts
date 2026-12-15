"use server";

import { refresh } from "next/cache";
import { asc, eq, max, sql } from "drizzle-orm";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { isOrigin } from "@/db/origins";
import { batches, DEFAULT_USER_ID, events, phenos, strains } from "@/db/schema";
import { phenoRange } from "../strains/pheno-range";
import { activeEvents, batchStatus, changesStage, voidBlocker } from "./batch-status";
import { dayIn, pickedTime } from "./event-time";
import { MAX_NOTES_LENGTH, MAX_PLANT_COUNT } from "./limits";
import { isStep, orderWarning } from "./stage-order";

export type CreateBatchState = { error?: string; ok?: boolean };
export type PopSeedsState = { error?: string; added?: string };
export type MoveBatchState = {
  error?: string;
  ok?: boolean;
  /** The move was backdated to before another move, so the current zone didn't change. */
  hasLaterMove?: boolean;
};
export type LogEventState = {
  error?: string;
  ok?: boolean;
  /** Not saved: the order looks wrong. Send this back as acceptedWarning to save anyway. */
  warning?: string;
  /** The event was backdated to before another stage event, so the stage didn't change. */
  hasLaterStage?: boolean;
};

export type VoidState = { error?: string; ok?: boolean };

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Locks a batch and reads the events that still count (not voided), oldest first.
 * Returns undefined if the batch doesn't exist.
 */
async function lockBatch(tx: Transaction, batchId: string) {
  // Lock the batch so two events sent at once are checked one after the other.
  const [batch] = await tx
    .select({ startingPlantCount: batches.startingPlantCount })
    .from(batches)
    .where(eq(batches.id, batchId))
    .for("update");
  if (!batch) return undefined;

  const all = await tx
    .select({
      id: events.id,
      type: events.type,
      zoneId: events.zoneId,
      lossCount: events.lossCount,
      voidsEventId: events.voidsEventId,
      occurredAt: events.occurredAt,
    })
    .from(events)
    .where(eq(events.batchId, batchId))
    .orderBy(asc(events.occurredAt), asc(events.createdAt));

  return { startingPlantCount: batch.startingPlantCount, logged: activeEvents(all) };
}

/**
 * Locks a batch and works out where a new event on the picked day fits among its events.
 * `what` names the new event in the error, e.g. "move".
 */
async function placeEvent(
  tx: Transaction,
  {
    batchId,
    day,
    timeZone,
    pickedAt,
    what,
  }: { batchId: string; day: string; timeZone: string; pickedAt: Date; what: string },
) {
  const batch = await lockBatch(tx, batchId);
  if (!batch) return { error: "That batch doesn't exist." };
  const { logged } = batch;

  const start = logged.find((e) => e.type === "sown" || e.type === "cloned");
  if (start && day < dayIn(timeZone, start.occurredAt)) {
    return { error: `The ${what} can't be before the batch was ${start.type}.` };
  }

  // A backdated event has no real time, so put it after everything already logged that
  // day. Otherwise noon could land before a start or move logged that afternoon.
  let occurredAt = pickedAt;
  for (const e of logged) {
    if (e.occurredAt > occurredAt && dayIn(timeZone, e.occurredAt) === day) {
      occurredAt = e.occurredAt;
    }
  }

  return {
    startingPlantCount: batch.startingPlantCount,
    occurredAt,
    logged,
    before: logged.filter((e) => e.occurredAt <= occurredAt),
    after: logged.filter((e) => e.occurredAt > occurredAt),
  };
}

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
      const placed = await placeEvent(tx, { batchId, day, timeZone, pickedAt, what: "move" });
      if (placed.error !== undefined) return { error: placed.error };
      const { startingPlantCount, occurredAt, before, after } = placed;

      if (batchStatus(startingPlantCount, before).zoneId === zoneId) {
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

      return { ok: true, hasLaterMove: after.some((e) => e.type === "moved") };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("moveBatch failed", err);
    return { error: "Couldn't save the move. Please try again." };
  }

  if (result.ok) refresh();
  return result;
}

/** Saves a stage event (rooted, to veg, flip, …) or a loss. Asks first if the order looks wrong. */
export async function logEvent(formData: FormData): Promise<LogEventState> {
  // TODO: check the logged-in user once logins exist.
  const batchId = String(formData.get("batchId") ?? "");
  const type = formData.get("type");
  const day = String(formData.get("date") ?? "");
  const timeZone = String(formData.get("timeZone") ?? "");
  const notes = String(formData.get("notes") ?? "").trim();
  const acceptedWarning = String(formData.get("acceptedWarning") ?? "");
  const lossCount = type === "loss" ? Number(formData.get("lossCount")) : null;
  const { occurredAt: pickedAt, error: dateError } = pickedTime(day, timeZone);

  if (!batchId) return { error: "Pick a batch." };
  if (type !== "loss" && !isStep(type)) return { error: "Pick an event." };
  if (lossCount !== null && (!Number.isInteger(lossCount) || lossCount < 1)) {
    return { error: "Plants lost must be a whole number of 1 or more." };
  }
  if (dateError !== undefined) return { error: dateError };
  if (notes.length > MAX_NOTES_LENGTH) {
    return { error: `Notes can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }

  let result: LogEventState;
  try {
    result = await db.transaction(async (tx): Promise<LogEventState> => {
      const placed = await placeEvent(tx, { batchId, day, timeZone, pickedAt, what: "event" });
      if (placed.error !== undefined) return { error: placed.error };
      const { startingPlantCount, occurredAt, logged, before, after } = placed;

      if (lossCount !== null) {
        // Counts every loss, even ones dated after this one, so the total can't go below 0.
        const { plantCount } = batchStatus(startingPlantCount, logged);
        if (lossCount > plantCount) {
          return {
            error:
              plantCount === 0
                ? "This batch has no plants left."
                : `This batch only has ${plantCount} ${plantCount === 1 ? "plant" : "plants"} left.`,
          };
        }
      }

      if (type !== "loss") {
        const loggedTypes = logged.map((e) => e.type);
        if (type === "rooted" && !loggedTypes.includes("cloned")) {
          return { error: "Only batches that started as clones can be rooted." };
        }
        const warning = orderWarning(
          type,
          loggedTypes,
          before.map((e) => e.type),
        );
        if (warning && warning !== acceptedWarning) return { warning };
      }

      await tx.insert(events).values({
        id: crypto.randomUUID(),
        type,
        occurredAt,
        batchId,
        userId: DEFAULT_USER_ID,
        lossCount,
        notes: notes || null,
        // The real clock, not now(), which is from before any wait for the lock above.
        createdAt: sql`clock_timestamp()`,
      });

      return { ok: true, hasLaterStage: type !== "loss" && after.some((e) => changesStage(e.type)) };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("logEvent failed", err);
    return { error: "Couldn't save the event. Please try again." };
  }

  if (result.ok) refresh();
  return result;
}

/** Marks events as mistakes by saving a "voided" event for each. The originals stay as they are. */
async function insertVoids(
  tx: Transaction,
  batchId: string,
  eventIds: string[],
  notes: string | null,
) {
  await tx.insert(events).values(
    eventIds.map((voidsEventId) => ({
      id: crypto.randomUUID(),
      type: "voided" as const,
      occurredAt: new Date(),
      batchId,
      userId: DEFAULT_USER_ID,
      voidsEventId,
      notes,
      // The real clock, not now(), which is from before any wait for the batch lock.
      createdAt: sql`clock_timestamp()`,
    })),
  );
}

/** Voids one event, so it no longer counts towards the batch's stage, zone or plant count. */
export async function voidEvent(formData: FormData): Promise<VoidState> {
  // TODO: check the logged-in user once logins exist.
  const batchId = String(formData.get("batchId") ?? "");
  const eventId = String(formData.get("eventId") ?? "");
  const notes = String(formData.get("notes") ?? "").trim();

  if (!batchId) return { error: "Pick a batch." };
  if (!eventId) return { error: "Pick an event." };
  if (notes.length > MAX_NOTES_LENGTH) {
    return { error: `The reason can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }

  let result: VoidState;
  try {
    result = await db.transaction(async (tx): Promise<VoidState> => {
      const batch = await lockBatch(tx, batchId);
      if (!batch) return { error: "That batch doesn't exist." };

      const event = batch.logged.find((e) => e.id === eventId);
      if (!event) return { error: "That event isn't on this batch, or is already voided." };
      const blocker = voidBlocker(event.type, batch.logged);
      if (blocker) return { error: blocker };

      await insertVoids(tx, batchId, [eventId], notes || null);
      return { ok: true };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("voidEvent failed", err);
    return { error: "Couldn't void the event. Please try again." };
  }

  if (result.ok) refresh();
  return result;
}

/** Brings an archived batch back by voiding its archive event. */
export async function unarchiveBatch(batchId: string): Promise<VoidState> {
  // TODO: check the logged-in user once logins exist.
  if (!batchId) return { error: "Pick a batch." };

  let result: VoidState;
  try {
    result = await db.transaction(async (tx): Promise<VoidState> => {
      const batch = await lockBatch(tx, batchId);
      if (!batch) return { error: "That batch doesn't exist." };
      if (batchStatus(batch.startingPlantCount, batch.logged).stage !== "Archived") {
        return { error: "That batch isn't archived." };
      }

      // Every archive event, in case it was archived twice. Voiding one would leave it archived.
      const archives = batch.logged.filter((e) => e.type === "archived");
      await insertVoids(
        tx,
        batchId,
        archives.map((e) => e.id),
        null,
      );
      return { ok: true };
    });
  } catch (err) {
    console.error("unarchiveBatch failed", err);
    return { error: "Couldn't unarchive the batch. Please try again." };
  }

  if (result.ok) refresh();
  return result;
}

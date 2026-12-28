import { and, asc, eq, inArray, isNotNull, notExists, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { rootId } from "./follow-ups";
import { db } from "@/db";
import { batches, DEFAULT_USER_ID, events, eventTags, phenos, strains } from "@/db/schema";
import { insertEventTags } from "../notes/save-tags";
import { activeEvents } from "./batch-status";

// Server-side only. Reads and fixes events inside a transaction, for the server actions.

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Reads the events of one or more batches that still count (not voided), oldest first. */
export async function readActiveEvents(tx: Transaction, ...batchIds: string[]) {
  const rows = await tx
    .select({
      id: events.id,
      batchId: events.batchId,
      type: events.type,
      zoneId: events.zoneId,
      lossCount: events.lossCount,
      weightGrams: events.weightGrams,
      weighedAs: events.weighedAs,
      trimGrams: events.trimGrams,
      larfGrams: events.larfGrams,
      outGrams: events.outGrams,
      meterReading: events.meterReading,
      heightCm: events.heightCm,
      scheduleTaskId: events.scheduleTaskId,
      taskName: events.taskName,
      taskSkipped: events.taskSkipped,
      aspect: events.aspect,
      detail: events.detail,
      score: events.score,
      cloudyPercent: events.cloudyPercent,
      plantPart: events.plantPart,
      followsEventId: events.followsEventId,
      review: events.review,
      reviewer: events.reviewer,
      wateringId: events.wateringId,
      voidsEventId: events.voidsEventId,
      occurredAt: events.occurredAt,
      isEstimated: events.isEstimated,
      notes: events.notes,
    })
    .from(events)
    .where(inArray(events.batchId, batchIds))
    .orderBy(asc(events.occurredAt), asc(events.createdAt));
  const active = activeEvents(rows);
  // Only notes have tags (T61). In here, so an event that's logged again never loses them.
  const noteIds = active.filter((e) => e.type === "note").map((e) => e.id);
  const tagsOf = new Map<string, string[]>();
  if (noteIds.length > 0) {
    const tags = await tx
      .select()
      .from(eventTags)
      .where(inArray(eventTags.eventId, noteIds))
      .orderBy(asc(eventTags.tagId));
    for (const { eventId, tagId } of tags) tagsOf.set(eventId, [...(tagsOf.get(eventId) ?? []), tagId]);
  }
  return active.map((e) => ({ ...e, tagIds: tagsOf.get(e.id) ?? [] }));
}

/**
 * What each event on these batches replaced, for rootId. Voided ones too, which readActiveEvents drops.
 */
export async function readReplaces(tx: Transaction, batchIds: string[]): Promise<Map<string, string | null>> {
  const rows = await tx
    .select({ id: events.id, replaces: events.replacesEventId })
    .from(events)
    .where(and(inArray(events.batchId, batchIds), isNotNull(events.replacesEventId)));
  return new Map(rows.map((r) => [r.id, r.replaces]));
}

/**
 * The split that made a batch, among its original's events that count, or undefined if it was undone.
 * Its notes can be fixed (T171) between reading the batch and its original, so a newer version counts.
 */
export async function findSplit(tx: Transaction, active: ActiveEvent[], splitEventId: string) {
  const split = active.find((e) => e.type === "split");
  if (!split || split.id === splitEventId) return split;
  const replaces = await readReplaces(tx, [split.batchId]);
  return rootId(split.id, replaces) === rootId(splitEventId, replaces) ? split : undefined;
}

/**
 * The follow-ups that count on a training or problem, on its batch or one split from it. Lock its
 * batch first: saving a follow-up locks it too (lockLines), so none can slip in.
 */
export async function followUpsOn(tx: Transaction, event: { id: string; batchId: string }) {
  const replaces = await readReplaces(tx, [event.batchId]);
  const versions = [event.id];
  for (let older = replaces.get(event.id); older; older = replaces.get(older)) versions.push(older);
  const voids = alias(events, "voids");
  return tx
    .select({ batchId: events.batchId, occurredAt: events.occurredAt, score: events.score })
    .from(events)
    .where(
      and(
        inArray(events.followsEventId, versions),
        notExists(tx.select({ id: voids.id }).from(voids).where(eq(voids.voidsEventId, events.id))),
      ),
    )
    .orderBy(asc(events.occurredAt));
}

/**
 * Locks these batches and every one they were split from, in ID order, so what a follow-up answers
 * can't be undone while it's saved.
 */
export async function lockLines(tx: Transaction, batchIds: string[]) {
  const ids = new Set(batchIds);
  for (let next = batchIds; next.length > 0; ) {
    const originals = await tx
      .select({ id: events.batchId })
      .from(batches)
      .innerJoin(events, eq(events.id, batches.splitEventId))
      .where(inArray(batches.id, next));
    next = originals.map((o) => o.id).filter((id) => !ids.has(id));
    for (const id of next) ids.add(id);
  }
  await tx
    .select({ id: batches.id })
    .from(batches)
    .where(inArray(batches.id, [...ids]))
    .orderBy(asc(batches.id))
    .for("update");
}

/**
 * Locks every batch of these phenos, in ID order, and returns their IDs. Looks again until there are
 * none new, since a split it waited for can have made more.
 */
export async function lockPhenoBatches(tx: Transaction, phenoIds: string[]): Promise<string[]> {
  let ids: string[] = [];
  for (;;) {
    const rows = await tx
      .select({ id: batches.id })
      .from(batches)
      .where(inArray(batches.phenoId, phenoIds))
      .orderBy(asc(batches.id))
      .for("update");
    if (rows.length === ids.length) return ids;
    ids = rows.map((b) => b.id);
  }
}

/**
 * Keeps the strains of these phenos from changing until the save is done. A pheno can go to another
 * strain while this waits (T62), so it looks again until the strains it locked are still theirs.
 * Before any batch is locked. A second look can lock out of ID order, only while a pop moves: at worst
 * Postgres refuses one of the saves, and it says to try again.
 */
export async function lockStrainsOf(tx: Transaction, phenoIds: string[]) {
  const read = async () =>
    phenoIds.length === 0
      ? []
      : (await tx.selectDistinct({ id: phenos.strainId }).from(phenos).where(inArray(phenos.id, phenoIds))).map((p) => p.id);
  const locked = new Set<string>();
  for (;;) {
    const next = (await read()).filter((id) => !locked.has(id));
    if (next.length === 0) return;
    await tx.select({ id: strains.id }).from(strains).where(inArray(strains.id, next)).orderBy(asc(strains.id)).for("share");
    for (const id of next) locked.add(id);
  }
}

export type ActiveEvent = Awaited<ReturnType<typeof readActiveEvents>>[number];

/** An event to log again. It still has the ID of the one it replaces, and why that was voided. */
export type Replacement = ActiveEvent & {
  reason: string | null;
  /** Keeps the old event's createdAt, so it stays in place among events at the exact same time. */
  keepsCreatedAt?: boolean;
};

/** Names of batches by ID, for messages, e.g. "Gelato #4 (Jan seeds)". */
export async function batchNames(tx: Transaction, batchIds: string[]): Promise<Map<string, string>> {
  const rows = await tx
    .select({
      id: batches.id,
      label: batches.label,
      number: phenos.number,
      strain: strains.name,
    })
    .from(batches)
    .innerJoin(phenos, eq(batches.phenoId, phenos.id))
    .innerJoin(strains, eq(phenos.strainId, strains.id))
    .where(inArray(batches.id, batchIds));
  return new Map(rows.map((b) => [b.id, `${b.strain} #${b.number} (${b.label})`]));
}

/** One batch's name for messages. */
export async function batchName(tx: Transaction, batchId: string): Promise<string> {
  return (await batchNames(tx, [batchId])).get(batchId) ?? "One of the batches";
}

/** Marks events as mistakes by saving a "voided" event for each. The originals stay as they are. */
export async function insertVoids(
  tx: Transaction,
  mistakes: { batchId: string; id: string; reason: string | null }[],
) {
  await tx.insert(events).values(
    mistakes.map(({ batchId, id: voidsEventId, reason }) => ({
      id: crypto.randomUUID(),
      type: "voided" as const,
      occurredAt: new Date(),
      batchId,
      userId: DEFAULT_USER_ID,
      voidsEventId,
      notes: reason,
      // The real clock, not now(), which is from before any wait for the batch lock.
      createdAt: sql`clock_timestamp()`,
    })),
  );
}

/**
 * Voids events and logs them again with their new time, notes, tags, estimated tag and weight, in the
 * order given. Each new event links to the one it replaces. Does nothing if there are none.
 */
export async function replaceEvents(
  tx: Transaction,
  batchId: string,
  replacements: Replacement[],
) {
  await replaceInBatches(tx, [replacements.map((e) => ({ ...e, batchId }))]);
}

/**
 * The same for several batches at once: one list of replacements per batch. Takes a few inserts
 * in total, since a seed pop can be 100 batches.
 */
export async function replaceInBatches(tx: Transaction, replacements: Replacement[][]) {
  const all = replacements.flat();
  if (all.length === 0) return;
  await insertVoids(tx, all);
  // Every batch's first one, then every second one, and so on. Each insert gets a later
  // createdAt, so a batch's events sort in this order.
  const most = Math.max(...replacements.map((r) => r.length));
  for (let i = 0; i < most; i++) {
    const next = replacements
      .flatMap((r) => r.slice(i, i + 1))
      .map((e) => ({ ...e, newId: crypto.randomUUID() }));
    await tx.insert(events).values(
      next.map(({ id, newId, type, occurredAt, isEstimated, batchId, zoneId, lossCount, weightGrams, weighedAs, trimGrams, larfGrams, outGrams, meterReading, heightCm, scheduleTaskId, taskName, taskSkipped, aspect, detail, score, cloudyPercent, plantPart, followsEventId, review, reviewer, wateringId, notes, ...e }) => ({
          id: newId,
          replacesEventId: id,
          type,
          occurredAt,
          isEstimated,
          batchId,
          userId: DEFAULT_USER_ID,
          // Only moves have a zone. Some events from before T41 have one too.
          zoneId: type === "moved" ? zoneId : null,
          lossCount,
          // A harvest or dry done keeps its weight, unless fixWeight gave it a new one.
          weightGrams,
          weighedAs,
          // Trimmed weights and dry dones only (T81, T89).
          trimGrams,
          larfGrams,
          // Washes and presses only (T126).
          outGrams,
          meterReading,
          // Heights only (T25).
          heightCm,
          // Tasks only (T18), or it would be due again.
          scheduleTaskId,
          taskName,
          taskSkipped,
          // Ratings, problems, trainings and follow-ups (T116, T26, T27).
          aspect,
          detail,
          score,
          cloudyPercent,
          plantPart,
          followsEventId,
          // Smoke reviews only (T29).
          review,
          reviewer,
          // Waterings only (T117).
          wateringId,
          notes,
          // The real clock, not now(), which is from before any wait for the batch lock.
          // The old one is copied inside the database, because a JavaScript date would round it.
          createdAt: e.keepsCreatedAt
            ? sql`(select created_at from events where id = ${id})`
            : sql`clock_timestamp()`,
        })),
    );
    await insertEventTags(tx, next.map(({ newId, tagIds }) => ({ id: newId, tagIds })));
    // The batches a split made go along with it (T171). The caller locks them, with the original.
    for (const { id, newId, type } of next) {
      if (type === "split") await tx.update(batches).set({ splitEventId: newId }).where(eq(batches.splitEventId, id));
    }
  }
}

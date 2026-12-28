import { and, eq, inArray, sql } from "drizzle-orm";
import { readActiveEvents, type Transaction } from "@/app/batches/saved-events";
import { batches, DEFAULT_USER_ID, events, huntBatches, hunts, phenos, strains } from "@/db/schema";
import { huntEditText, huntNameError, mixedStrainsQuestion } from "./hunt-checks";

// Server-side only. Puts batches in a hunt inside another save's transaction (T305): the hunt's own
// page, Add batch, Pop seeds and Split. Not a "use server" file: nothing here may be called from the
// browser. Lock the strains first, then the hunt, then the batches in ID order.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const HUNT_GONE = "That hunt doesn't exist any more. Nothing was saved.";

/** Doesn't block a split, which points its new batches at the hunt (FOR KEY SHARE). */
export async function lockHunt(tx: Transaction, huntId: string) {
  const [hunt] = await tx.select().from(hunts).where(eq(hunts.id, huntId)).for("no key update");
  return hunt;
}

/** The question if these strains bring a new one into a hunt, or undefined if there's nothing to ask. */
export async function strainQuestion(tx: Transaction, huntId: string, strainIds: string[]): Promise<string | undefined> {
  const rows = await tx
    .select({ id: batches.id, splitEventId: batches.splitEventId, strainId: strains.id, name: strains.name })
    .from(huntBatches)
    .innerJoin(batches, eq(batches.id, huntBatches.batchId))
    .innerJoin(phenos, eq(phenos.id, batches.phenoId))
    .innerJoin(strains, eq(strains.id, phenos.strainId))
    .where(eq(huntBatches.huntId, huntId));
  // Only what the hunt's page lists.
  const { listed: inHunt } = await sortBySplit(tx, rows);
  const added = [...new Set(strainIds)].filter((id) => !inHunt.some((b) => b.strainId === id));
  if (added.length === 0) return undefined;
  const names = await tx.select({ name: strains.name }).from(strains).where(inArray(strains.id, added));
  return mixedStrainsQuestion([...inHunt, ...names].map((s) => s.name));
}

/** Which of these batches were split up, which came from a split that was undone, and which a page lists. */
export async function sortBySplit<T extends { id: string; splitEventId: string | null }>(tx: Transaction, rows: T[]) {
  if (rows.length === 0) return { splitUp: new Set<string>(), undone: new Set<string>(), listed: [] as T[] };
  const own = await readActiveEvents(tx, ...rows.map((b) => b.id));
  const splitUp = new Set(own.filter((e) => e.type === "split").map((e) => e.batchId));
  const undone = new Set<string>();
  // A split whose notes were fixed (T171) is voided too, but a newer version of it still counts.
  let left = rows.flatMap((b) => (b.splitEventId ? [{ batchId: b.id, splitId: b.splitEventId }] : []));
  while (left.length > 0) {
    const splitIds = left.map((b) => b.splitId);
    const voids = await tx.select({ id: events.voidsEventId }).from(events).where(inArray(events.voidsEventId, splitIds));
    const newer = await tx
      .select({ id: events.id, replaces: events.replacesEventId })
      .from(events)
      .where(and(eq(events.type, "split"), inArray(events.replacesEventId, splitIds)));
    const voided = left.filter((b) => voids.some((v) => v.id === b.splitId));
    left = voided.flatMap(({ batchId, splitId }) => {
      const next = newer.find((e) => e.replaces === splitId);
      if (!next) undone.add(batchId);
      return next ? [{ batchId, splitId: next.id }] : [];
    });
  }
  return { splitUp, undone, listed: rows.filter((b) => !splitUp.has(b.id) && !undone.has(b.id)) };
}

/** Puts batches that aren't in the hunt yet in it, and says so on each one's timeline. */
export async function joinHunt(tx: Transaction, hunt: { id: string; name: string }, batchIds: string[]) {
  await tx.insert(huntBatches).values(batchIds.map((batchId) => ({ huntId: hunt.id, batchId })));
  await noteHuntEdit(tx, batchIds, huntEditText({ to: hunt.name }));
}

/** Logs a change of a batch's hunt like any other edit. */
export async function noteHuntEdit(tx: Transaction, batchIds: string[], text: string) {
  await tx.insert(events).values(
    batchIds.map((batchId) => ({
      id: crypto.randomUUID(),
      type: "edited" as const,
      occurredAt: new Date(),
      batchId,
      userId: DEFAULT_USER_ID,
      notes: text,
      // The real clock, not now(), which is from before any wait for the locks.
      createdAt: sql`clock_timestamp()`,
    })),
  );
}

/** A split's new batches stay in every hunt of the original, with its control mark. Lock the original first. */
export async function copyHunts(tx: Transaction, fromBatchId: string, toBatchIds: string[]) {
  const rows = await tx.select().from(huntBatches).where(eq(huntBatches.batchId, fromBatchId));
  if (rows.length === 0) return;
  await tx.insert(huntBatches).values(toBatchIds.flatMap((batchId) => rows.map((row) => ({ ...row, batchId }))));
}

type HuntPick = { id: string } | { newName: string } | undefined;

/** The hunt picked on Add batch or Pop seeds: none, one there is ("huntId"), or a new one ("huntName"). */
export function readHuntPick(formData: FormData): { pick: HuntPick; error?: undefined } | { error: string } {
  const id = String(formData.get("huntId") ?? "");
  if (!id) return { pick: undefined };
  if (id !== "new") return UUID.test(id) ? { pick: { id: id.toLowerCase() } } : { error: "Pick a hunt." };
  const newName = String(formData.get("huntName") ?? "").trim();
  const error = huntNameError(newName);
  return error ? { error } : { pick: { newName } };
}

/**
 * Locks the picked hunt and asks about a second strain, before anything is saved. Call `join` as the
 * last step, once the batches are in: a returned error doesn't undo a transaction, so a new hunt must
 * never go in before a check that can still refuse.
 */
export async function openHunt(
  tx: Transaction,
  pick: HuntPick,
  strainId: string,
  accepted: string,
): Promise<{ join: (batchIds: string[]) => Promise<void>; error?: undefined; question?: undefined } | { error: string; question?: undefined } | { question: string; error?: undefined }> {
  if (!pick) return { join: async () => {} };
  if ("newName" in pick) {
    return {
      join: async (batchIds) => {
        const hunt = { id: crypto.randomUUID(), name: pick.newName };
        await tx.insert(hunts).values(hunt);
        await joinHunt(tx, hunt, batchIds);
      },
    };
  }
  const hunt = await lockHunt(tx, pick.id);
  if (!hunt) return { error: HUNT_GONE };
  const question = await strainQuestion(tx, hunt.id, [strainId]);
  if (question && question !== accepted) return { question };
  return { join: (batchIds) => joinHunt(tx, hunt, batchIds) };
}

/** Takes batches out of a hunt, without a word on their timeline. */
export async function deleteFromHunt(tx: Transaction, huntId: string, batchIds: string[]) {
  await tx.delete(huntBatches).where(and(eq(huntBatches.huntId, huntId), inArray(huntBatches.batchId, batchIds)));
}

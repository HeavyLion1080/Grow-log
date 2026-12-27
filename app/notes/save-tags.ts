import { inArray } from "drizzle-orm";
import type { Transaction } from "@/app/batches/saved-events";
import { eventTags, noteTags } from "@/db/schema";
import { isId, tagsError } from "./tag-checks";

// Server-side only. For saves of notes, inside their transaction.

/** Why a note can't have these tags, or undefined. It can keep a hidden one it `had`. */
export async function checkTags(tx: Transaction, tagIds: string[], had: string[] = []) {
  if (tagIds.length === 0) return undefined;
  if (!tagIds.every(isId)) return tagsError(tagIds, []);
  // Locked, so one isn't hidden halfway.
  const rows = await tx
    .select()
    .from(noteTags)
    .where(inArray(noteTags.id, tagIds))
    .orderBy(noteTags.id)
    .for("share");
  return tagsError(
    tagIds,
    rows.map((t) => ({ ...t, isHidden: t.removedAt !== null })),
    had,
  );
}

/** Saves which tags each note has. Call it after the notes themselves are saved. */
export async function insertEventTags(tx: Transaction, notes: { id: string; tagIds: string[] }[]) {
  const rows = notes.flatMap(({ id, tagIds }) => tagIds.map((tagId) => ({ eventId: id, tagId })));
  if (rows.length > 0) await tx.insert(eventTags).values(rows);
}

import { and, asc, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { photos } from "@/db/schema";
import type { ShownPhoto } from "./photo-rules";

// Server-side only.

type Batch = { id: string; label: string; splitFrom?: { id: string } };

/**
 * A batch's photos, and for a part of a split the ones taken before it. `splitAt` is when a batch was
 * split off, so later photos of the batch it came from aren't in there.
 */
export async function loadBatchPhotos(
  batch: Batch,
  batchById: (id: string) => Batch | undefined,
  splitAt: (batchId: string) => Date | undefined,
): Promise<ShownPhoto[]> {
  const line: { batch: Batch; until?: Date }[] = [{ batch }];
  for (let b = batch; b.splitFrom; ) {
    const original = batchById(b.splitFrom.id);
    if (!original || line.some((l) => l.batch.id === original.id)) break;
    line.push({ batch: original, until: splitAt(b.id) });
    b = original;
  }
  const rows = await db
    .select({ id: photos.id, batchId: photos.batchId, takenAt: photos.takenAt, caption: photos.caption, width: photos.width, height: photos.height })
    .from(photos)
    .where(and(inArray(photos.batchId, line.map((l) => l.batch.id)), isNull(photos.removedAt)))
    .orderBy(asc(photos.takenAt), asc(photos.createdAt));
  return rows.flatMap(({ batchId, ...photo }) => {
    const source = line.find((l) => l.batch.id === batchId)!;
    if (source.until && photo.takenAt > source.until) return [];
    return [{ ...photo, loggedOn: source.batch === batch ? undefined : source.batch.label }];
  });
}

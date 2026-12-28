import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { photos, plants } from "@/db/schema";
import type { ShownPhoto } from "./photo-rules";

// Server-side only.

type Batch = { id: string; label: string; splitFrom?: { id: string }; splitEventId?: string | null; logged: { id: string; occurredAt: Date }[] };

/** Every photo of these batches, by batch, and for a part of a split the ones taken before it too. */
export async function loadPhotos(batches: Batch[], batchById: (id: string) => Batch | undefined): Promise<Map<string, ShownPhoto[]>> {
  const lines = batches.map((batch) => {
    // `until` is when it was split off, so later photos of the batch it came from aren't in there.
    const line: { batch: Batch; until?: Date }[] = [{ batch }];
    for (let b = batch; b.splitFrom; ) {
      const original = batchById(b.splitFrom.id);
      if (!original || line.some((l) => l.batch.id === original.id)) break;
      const splitEventId = b.splitEventId;
      line.push({ batch: original, until: original.logged.find((e) => e.id === splitEventId)?.occurredAt });
      b = original;
    }
    return { batch, line };
  });
  const ids = [...new Set(lines.flatMap((l) => l.line.map((x) => x.batch.id)))];
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({
      id: photos.id, batchId: photos.batchId, takenAt: photos.takenAt, caption: photos.caption, width: photos.width, height: photos.height,
      eventId: photos.eventId, plantId: photos.plantId, code: plants.code,
    })
    .from(photos)
    .leftJoin(plants, eq(plants.id, photos.plantId))
    .where(and(inArray(photos.batchId, ids), isNull(photos.removedAt)))
    .orderBy(asc(photos.takenAt), asc(photos.createdAt));
  const byBatch = Map.groupBy(rows, (r) => r.batchId);
  return new Map(
    lines.map(({ batch, line }) => [
      batch.id,
      line
        .flatMap(({ batch: source, until }) =>
          (byBatch.get(source.id) ?? [])
            .filter((p) => !until || p.takenAt <= until)
            .map(({ id, takenAt, caption, width, height, eventId, plantId, code }): ShownPhoto => ({
              id, takenAt, caption, width, height, eventId,
              plant: plantId && code !== null ? { id: plantId, code } : undefined,
              loggedOn: source === batch ? undefined : source.label,
            })),
        )
        .sort((a, b) => a.takenAt.getTime() - b.takenAt.getTime()),
    ]),
  );
}

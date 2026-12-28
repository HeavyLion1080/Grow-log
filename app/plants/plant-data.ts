import { asc, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { eventPlants, plantMarks, plantPlaces, plants } from "@/db/schema";
import type { MarkKind } from "./marks";
import { rootId } from "@/app/batches/follow-ups";
import { plantsNow, type PlantBatch } from "./plants";

/** Every plant with an ID, and where it is now. Server-side only. */
export async function loadPlants(batchById: (id: string) => PlantBatch | undefined) {
  const [rows, places, marks] = await Promise.all([
    db.select().from(plants),
    db.selectDistinctOn([plantPlaces.plantId]).from(plantPlaces).orderBy(plantPlaces.plantId, desc(plantPlaces.createdAt)),
    db.select().from(plantMarks).where(isNull(plantMarks.removedAt)).orderBy(asc(plantMarks.seenAt), asc(plantMarks.createdAt)),
  ]);
  const placeOf = new Map(places.map((p) => [p.plantId, p]));
  const marksOf = Map.groupBy(marks, (m) => m.plantId);
  return plantsNow(
    rows.map(({ id, code, batchId }) => ({
      id, code, batchId, place: placeOf.get(id),
      marks: (marksOf.get(id) ?? []).map(({ id, what, isMore, heightCm, notes, seenAt }) => ({ id, what: what as MarkKind, isMore, heightCm, notes, seenAt })),
    })),
    batchById,
  );
}

/** Which plant each of these events was about, by the event's ID, also once it was fixed since. */
export async function loadPlantsOnEvents(events: { id: string; replacesEventId: string | null }[]): Promise<Record<string, { id: string; code: number }>> {
  const rows = await db.select({ eventId: eventPlants.eventId, id: plants.id, code: plants.code }).from(eventPlants).innerJoin(plants, eq(plants.id, eventPlants.plantId));
  if (rows.length === 0) return {};
  const replaces = new Map(events.map((e) => [e.id, e.replacesEventId]));
  const byRoot = new Map(rows.map(({ eventId, id, code }) => [rootId(eventId, replaces), { id, code }]));
  return Object.fromEntries(events.flatMap((e) => {
    const plant = byRoot.get(rootId(e.id, replaces));
    return plant ? [[e.id, plant]] : [];
  }));
}

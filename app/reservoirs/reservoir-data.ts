import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { readings, reservoirs, tableReservoirs } from "@/db/schema";
import type { Feeding, Reservoir, WaterReading } from "./reservoirs";

// Server-side only. Removed rows are left out everywhere.

const columns = {
  id: readings.id,
  // Only read on a reservoir's rows, so it's always set.
  reservoirId: sql<string>`${readings.reservoirId}`,
  takenAt: readings.takenAt,
  ec: readings.ec,
  ph: readings.ph,
  waterTempC: readings.waterTempC,
};

/** Every reservoir, hidden ones too, in the order they were added. */
export async function loadReservoirs(): Promise<Reservoir[]> {
  const all = await db.select().from(reservoirs).orderBy(asc(reservoirs.createdAt), asc(reservoirs.name));
  return all.map(({ id, name, capacityGallons, hiddenAt }) => ({ id, name, capacityGallons, isHidden: hiddenAt !== null }));
}

/** What fed every table from when. */
export async function loadFeeding(): Promise<Feeding[]> {
  return db
    .select({
      id: tableReservoirs.id,
      tableId: tableReservoirs.tableId,
      reservoirId: tableReservoirs.reservoirId,
      fromDay: tableReservoirs.fromDay,
    })
    .from(tableReservoirs)
    .where(isNull(tableReservoirs.removedAt));
}

/** Each reservoir's newest reading and its newest one with an EC, by reservoir ID (`LatestWater`). */
export async function loadLatestWater(): Promise<{ newest: Map<string, WaterReading>; withEc: Map<string, WaterReading> }> {
  const newest = async (isWithEc: boolean) => {
    const rows = await db
      .selectDistinctOn([readings.reservoirId], columns)
      .from(readings)
      .where(and(isNotNull(readings.reservoirId), isNull(readings.removedAt), isWithEc ? isNotNull(readings.ec) : undefined))
      .orderBy(asc(readings.reservoirId), desc(readings.takenAt), desc(readings.createdAt));
    return new Map(rows.map((r) => [r.reservoirId, r]));
  };
  const [all, withEc] = await Promise.all([newest(false), newest(true)]);
  return { newest: all, withEc };
}

/** A reservoir's newest readings, newest first, up to a number of them. */
export async function loadWater(reservoirId: string, limit: number): Promise<WaterReading[]> {
  return db
    .select(columns)
    .from(readings)
    .where(and(eq(readings.reservoirId, reservoirId), isNull(readings.removedAt)))
    .orderBy(desc(readings.takenAt), desc(readings.createdAt))
    .limit(limit);
}

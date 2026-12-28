import { inArray, sql } from "drizzle-orm";
import type { Transaction } from "@/app/batches/saved-events";
import { plants } from "@/db/schema";

// Where plants really are, asked while saving (T320). Server-side only.

/** How the page showed a plant. */
export type SeenPlant = { id: string; batchId: string; isGone: boolean };

/**
 * Every plant's batch now, in SQL: its newest place, and the batch it was split from if that split was
 * undone, like `plantsNow`.
 */
export const PLACES_NOW = sql`
  WITH RECURSIVE line AS (
    SELECT p.id, coalesce(place.batch_id, p.batch_id) AS batch_id, coalesce(place.is_gone, false) AS is_gone, 0 AS up
    FROM plants p
    LEFT JOIN LATERAL (SELECT * FROM plant_places WHERE plant_id = p.id ORDER BY created_at DESC LIMIT 1) place ON true
    UNION ALL
    SELECT line.id, split.batch_id, line.is_gone, line.up + 1
    FROM line JOIN batches b ON b.id = line.batch_id JOIN events split ON split.id = b.split_event_id
    WHERE EXISTS (SELECT 1 FROM events v WHERE v.voids_event_id = split.id)
  ), places_now AS (SELECT DISTINCT ON (id) id, batch_id, is_gone FROM line ORDER BY id, up DESC)`;

const CHANGED = "This plant was changed since the page opened, maybe on another phone. Nothing was saved. Check it and try again.";

/**
 * Locks plants, in ID order, and says so if one isn't where the page showed it. `now` has where each one
 * is. Everything that saves something about a plant goes through this first.
 */
export async function lockPlants(tx: Transaction, seen: SeenPlant[]): Promise<{ error: string; now: Map<string, SeenPlant> } | { error?: undefined; now: Map<string, SeenPlant> }> {
  const ids = seen.map((s) => s.id.toLowerCase());
  await tx.select({ id: plants.id }).from(plants).where(inArray(plants.id, ids)).orderBy(plants.id).for("update");
  const { rows } = await tx.execute<{ id: string; batch_id: string; is_gone: boolean }>(sql`${PLACES_NOW} SELECT * FROM places_now WHERE id IN ${ids}`);
  const now = new Map(rows.map((r) => [r.id, { id: r.id, batchId: r.batch_id, isGone: r.is_gone }]));
  const isSame = seen.every((s) => {
    const is = now.get(s.id.toLowerCase());
    return is && is.batchId === s.batchId.toLowerCase() && is.isGone === s.isGone;
  });
  return isSame ? { now } : { error: CHANGED, now };
}

/** The first batch of a split line, so plants only go to batches they can have been split into. */
export async function firstBatch(tx: Transaction, batchId: string): Promise<string | undefined> {
  const { rows } = await tx.execute<{ id: string }>(sql`
    WITH RECURSIVE line AS (
      SELECT id, split_event_id, 0 AS up FROM batches WHERE id = ${batchId}
      UNION ALL
      SELECT b.id, b.split_event_id, line.up + 1 FROM line JOIN events e ON e.id = line.split_event_id JOIN batches b ON b.id = e.batch_id
    ) SELECT id FROM line ORDER BY up DESC LIMIT 1`);
  return rows[0]?.id;
}

import { sql } from "drizzle-orm";
import { db } from "@/db";
import { PLACES_NOW } from "./check-plants";
import { markText, type MarkKind } from "./marks";

/** What a harvest does with a plant that's different from the rest (T114). */
export type PlantChoice = "count" | "leave_out";
export type TaggedPlant = { id: string; code: number; text: string; choice?: PlantChoice };

/**
 * The plants that were marked as different (T113), by the batch they're in now. An answer is about the
 * batch it was given for, so a plant split off since starts without one. Server-side only.
 */
export async function loadTagged(): Promise<Map<string, TaggedPlant[]>> {
  const { rows } = await db.execute<{ id: string; code: number; batch_id: string; choice: PlantChoice | null; marks: { what: MarkKind; isMore: boolean | null; heightCm: number | null }[] }>(sql`
    ${PLACES_NOW}
    SELECT p.id, p.code, places_now.batch_id,
      (SELECT choice FROM plant_choices c WHERE c.plant_id = p.id AND c.batch_id = places_now.batch_id ORDER BY c.created_at DESC LIMIT 1) AS choice,
      (SELECT json_agg(json_build_object('what', m.what, 'isMore', m.is_more, 'heightCm', m.height_cm) ORDER BY m.seen_at, m.created_at)
        FROM plant_marks m WHERE m.plant_id = p.id AND m.removed_at IS NULL) AS marks
    FROM places_now JOIN plants p ON p.id = places_now.id
    WHERE NOT places_now.is_gone AND EXISTS (SELECT 1 FROM plant_marks m WHERE m.plant_id = p.id AND m.removed_at IS NULL)
    ORDER BY p.code`);
  const byBatch = new Map<string, TaggedPlant[]>();
  for (const { id, code, batch_id, choice, marks } of rows) {
    const text = [...new Set(marks.map(markText))].join(", ");
    byBatch.set(batch_id, [...(byBatch.get(batch_id) ?? []), { id, code, text, choice: choice ?? undefined }]);
  }
  return byBatch;
}

import { sql } from "drizzle-orm";
import { db } from "@/db";
import { pollen } from "@/db/schema";
import { pollenAmount } from "./crosses";

// Server-side only.

export type BreedingText = { text: string; crossId?: string; countsInAverages?: boolean };

/** What a pollination or a pollen entry says on a timeline, by the first version of its event. */
export async function loadBreedingTexts(): Promise<Map<string, BreedingText>> {
  const [crossed, kept] = await Promise.all([
    db.execute<{ id: string; event_id: string; father_kind: string; father_name: string | null; father: string | null; is_whole: boolean; counts_in_averages: boolean }>(sql`
      SELECT c.id, c.event_id, c.father_kind, c.father_name, c.is_whole, c.counts_in_averages, s.name || ' #' || p.number AS father
      FROM crosses c
      LEFT JOIN pollen ON pollen.id = c.pollen_id LEFT JOIN events e ON e.id = pollen.event_id LEFT JOIN batches b ON b.id = e.batch_id
      LEFT JOIN phenos p ON p.id = coalesce(c.father_pheno_id, b.pheno_id) LEFT JOIN strains s ON s.id = p.strain_id`),
    db.select({ eventId: pollen.eventId, amount: pollen.amount, unit: pollen.unit }).from(pollen),
  ]);
  return new Map<string, BreedingText>([
    ...crossed.rows.map((c) => {
      const father = c.father ?? c.father_name ?? (c.father_kind === "several" ? "one of several males" : undefined);
      const text = `Pollinated ${father ? `with ${c.father_kind === "pollen" ? "kept pollen of " : ""}${father}` : "by an unknown plant"}${c.is_whole ? "" : ", only some branches"}`;
      return [c.event_id, { text, crossId: c.id, countsInAverages: c.counts_in_averages }] as const;
    }),
    ...kept.map((p) => [p.eventId, { text: `Pollen collected: ${pollenAmount(p.amount, p.unit)}` }] as const),
  ]);
}

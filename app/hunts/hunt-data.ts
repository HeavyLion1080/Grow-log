import { asc } from "drizzle-orm";
import { db } from "@/db";
import { huntBatches, hunts } from "@/db/schema";

// Server-side only. Not in loadBatches, which every page uses.

/** Every hunt with its batches' IDs and which are controls, newest first. */
export async function loadHunts() {
  const [all, rows] = await Promise.all([
    db.select().from(hunts).orderBy(asc(hunts.createdAt), asc(hunts.name)),
    db.select().from(huntBatches),
  ]);
  const byHunt = Map.groupBy(rows, (r) => r.huntId);
  return all
    .map(({ id, name }) => {
      const own = byHunt.get(id) ?? [];
      return {
        id,
        name,
        batchIds: new Set(own.map((r) => r.batchId)),
        controlIds: new Set(own.filter((r) => r.isControl).map((r) => r.batchId)),
      };
    })
    .reverse();
}

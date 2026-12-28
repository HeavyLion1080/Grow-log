import { asc, eq, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { plantMarks, plantPlaces, plants } from "@/db/schema";
import type { loadBatches } from "../batches/batch-data";
import type { MarkKind } from "./marks";
import { everythingSeen, findings } from "./spot-or-plant";

/** What keeps coming back in one zone, or on one pheno (T115). Server-side only. */
export async function loadFindings({ batches, roomOptions }: Pick<Awaited<ReturnType<typeof loadBatches>>, "batches" | "roomOptions">) {
  const [marks, places] = await Promise.all([
    db
      .select({ id: plantMarks.id, batchId: plantMarks.batchId, plantCode: plants.code, what: plantMarks.what, isMore: plantMarks.isMore, seenAt: plantMarks.seenAt })
      .from(plantMarks)
      .innerJoin(plants, eq(plants.id, plantMarks.plantId))
      .where(isNull(plantMarks.removedAt)),
    db
      .select({ plantCode: plants.code, zoneId: plantPlaces.zoneId, spot: plantPlaces.spot })
      .from(plantPlaces)
      .innerJoin(plants, eq(plants.id, plantPlaces.plantId))
      .where(isNotNull(plantPlaces.spot))
      .orderBy(asc(plantPlaces.createdAt)),
  ]);
  const seen = everythingSeen(batches, marks.map((m) => ({ ...m, what: m.what as MarkKind })), places.map((p) => ({ plantCode: p.plantCode, zoneId: p.zoneId!, spot: p.spot! })));
  const roomTypes = new Map(roomOptions.flatMap((r) => r.tables.flatMap((t) => t.zones.map((z) => [z.id, r.type] as const))));
  const names = new Map(batches.map((b) => [b.phenoId, `${b.strainName} #${b.phenoNumber}`]));
  return { ...findings(batches, seen, roomTypes), nameOf: (phenoId: string) => names.get(phenoId) ?? "" };
}

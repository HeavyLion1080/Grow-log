import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { crosses, phenos, pollen, seedLots, strains } from "@/db/schema";
import type { loadBatches } from "../batches/batch-data";
import { rootId } from "../batches/follow-ups";
import { type BredPheno, type Cross, parentsOf, type Pollen, pollenLeft, type Seedling, type SeedLot } from "./crosses";

// Server-side only.

type Batches = Awaited<ReturnType<typeof loadBatches>>["batches"];

/** Every cross, all pollen and all seeds that count, with what's worked out from them (T118 to T120). */
export async function loadBreeding(batches: Batches) {
  const [crossRows, pollenRows, lotRows, phenoRows] = await Promise.all([
    db.select().from(crosses),
    db.select().from(pollen),
    db.select({ lot: seedLots, strainName: strains.name }).from(seedLots).innerJoin(strains, eq(strains.id, seedLots.strainId)).orderBy(asc(seedLots.createdAt)),
    db
      .select({ id: phenos.id, strainId: phenos.strainId, number: phenos.number, sex: phenos.sex, seedLotId: phenos.seedLotId, strain: strains.name, origin: strains.origin })
      .from(phenos)
      .innerJoin(strains, eq(strains.id, phenos.strainId))
      .orderBy(asc(strains.name), asc(phenos.number)),
  ]);
  const counting = batches.filter((b) => !b.isSplitUndone);
  const replaces = new Map(batches.flatMap((b) => b.logged.map((e) => [e.id, e.replacesEventId] as const)));
  // Each event that counts, with the batch it was logged on, by its first version.
  const eventOf = new Map(
    counting.flatMap((b) => {
      const own = new Set(b.logged.map((e) => e.id));
      return b.history.flatMap((e) => ((e.type === "pollinated" || e.type === "pollen_collected") && own.has(e.id) ? [[rootId(e.id, replaces), { event: e, batch: b }] as const] : []));
    }),
  );
  const madePollen = new Set(counting.flatMap((b) => (b.history.some((e) => e.type === "herm" || e.type === "reversed") ? [b.phenoId] : [])));

  const keptPollen: Pollen[] = pollenRows.flatMap((p) => {
    const found = eventOf.get(p.eventId);
    if (!found) return [];
    const { event, batch } = found;
    return [{
      id: p.id, phenoId: batch.phenoId, batchId: batch.id, name: `${batch.strainName} #${batch.phenoNumber}`, at: event.occurredAt, isEstimated: event.isEstimated,
      amount: p.amount, unit: p.unit, keptWhere: p.keptWhere, goneOn: p.goneOn,
    }];
  });
  const allCrosses: Cross[] = crossRows
    .flatMap((c) => {
      const found = eventOf.get(c.eventId);
      if (!found) return [];
      const { event, batch } = found;
      return [{
        id: c.id, batchId: batch.id, batchLabel: batch.label, motherPhenoId: batch.phenoId, at: event.occurredAt, isEstimated: event.isEstimated, notes: event.notes,
        fatherKind: c.fatherKind, fatherPhenoId: c.fatherPhenoId ?? keptPollen.find((p) => p.id === c.pollenId)?.phenoId, fatherName: c.fatherName,
        pollenId: c.pollenId, pollenUsed: c.pollenUsed, pollenFrom: c.pollenFrom, isWhole: c.isWhole, countsInAverages: c.countsInAverages,
      }];
    })
    .sort((a, b) => +b.at - +a.at);
  const lots: SeedLot[] = lotRows.map(({ lot, strainName }) => ({
    id: lot.id, strainId: lot.strainId, strainName, crossId: lot.crossId, seedCount: lot.seedCount, gotOn: lot.gotOn, keptWhere: lot.keptWhere, isFeminized: lot.isFeminized, notes: lot.notes,
  }));
  const bred: BredPheno[] = phenoRows.map((p) => ({
    id: p.id, strainId: p.strainId, name: `${p.strain} #${p.number}`, sex: p.sex, seedLotId: p.seedLotId, isFromSeed: p.origin === "seed", madePollen: madePollen.has(p.id),
  }));
  const [phenosById, lotsById, crossesById] = [new Map(bred.map((p) => [p.id, p])), new Map(lots.map((l) => [l.id, l])), new Map(allCrosses.map((c) => [c.id, c]))];
  const all = { phenoById: (id: string) => phenosById.get(id), lotById: (id: string) => lotsById.get(id), crossById: (id: string) => crossesById.get(id) };
  const inLot = Map.groupBy(bred.filter((p) => p.seedLotId), (p) => p.seedLotId!);
  const batchesOf = Map.groupBy(counting, (b) => b.phenoId);

  return {
    ...all,
    phenos: bred,
    crosses: allCrosses,
    lots,
    pollen: keptPollen.map((p) => ({ ...p, left: pollenLeft(p, allCrosses) })).sort((a, b) => +b.at - +a.at),
    parents: (phenoId: string) => parentsOf(phenoId, all),
    phenosOf: (lotId: string) => inLot.get(lotId) ?? [],
    /** How each plant popped from these seeds did (T120). One that's past seedling came up, also without a sprout date. */
    seedlings: (lotId: string): Seedling[] =>
      (inLot.get(lotId) ?? []).map((p) => {
        const own = batchesOf.get(p.id) ?? [];
        return {
          phenoId: p.id,
          sex: p.sex,
          hermed: own.some((b) => b.history.some((e) => e.type === "herm")),
          cameUp: own.some((b) => b.history.some((e) => ["sprouted", "to_veg", "flipped", "flowering", "harvested", "frozen"].includes(e.type))),
        };
      }),
  };
}
export type Breeding = Awaited<ReturnType<typeof loadBreeding>>;

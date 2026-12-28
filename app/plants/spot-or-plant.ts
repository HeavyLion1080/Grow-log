import { ASPECT_NAMES, type Aspect } from "../../db/see-and-do";
import type { RoomType } from "../../db/room-types";
import { MARKS, type MarkKind } from "./marks";

// Whether something keeps coming back because of the spot or because of the plant (T115). Worked out from
// what was logged, never stored, and never said as a sure answer.

/** This many different phenos in one zone, or this many zones for one pheno, before it says anything. */
export const MIN_SEEN = 3;

/** Something wrong or different, once: a herm, a disease or deficiency, or a mark on one plant. */
export type Seen = { id: string; what: string; phenoId: string; zoneId: string; spot?: number };

type Event = { id: string; type: string; aspect?: Aspect | null; detail?: string | null; plantCode?: number; zoneId: string | null; occurredAt: Date };
export type SpotBatch = { id: string; phenoId: string; isSplitUndone: boolean; history: Event[] };
type Mark = { id: string; batchId: string; plantCode: number; what: MarkKind; isMore: boolean | null; seenAt: Date };
/** Where a plant stood in a zone, newest last. */
type Place = { plantCode: number; zoneId: string; spot: number };

/** What an event says, or undefined if it isn't about this. Pests walk from plant to plant, so they say nothing about a spot. */
function whatOf({ type, aspect, detail }: Event): string | undefined {
  if (type === "herm") return "Herm";
  if (type !== "problem" || !aspect || aspect === "pest") return undefined;
  return `${ASPECT_NAMES[aspect]}${detail ? `: ${detail}` : ""}`;
}

export function everythingSeen(batches: SpotBatch[], marks: Mark[], places: Place[]): Seen[] {
  const spotOf = (plantCode: number | undefined, zoneId: string) => places.findLast((p) => p.plantCode === plantCode && p.zoneId === zoneId)?.spot;
  // By ID: what's from before a split is on every batch split from it.
  const seen = new Map<string, Seen>();
  for (const { phenoId, isSplitUndone, history } of batches) {
    if (isSplitUndone) continue;
    let zoneId: string | null = null;
    for (const e of history) {
      if (e.type === "moved") zoneId = e.zoneId;
      const what = whatOf(e);
      if (what && zoneId) seen.set(e.id, { id: e.id, what, phenoId, zoneId, spot: spotOf(e.plantCode, zoneId) });
    }
  }
  for (const { id, batchId, plantCode, what, isMore, seenAt } of marks) {
    // "Something else" can be anything, so two of them aren't the same.
    if (what === "other") continue;
    const batch = batches.find((b) => b.id === batchId);
    const moves = batch?.history.filter((e) => e.type === "moved") ?? [];
    const zoneId = (moves.findLast((e) => e.occurredAt <= seenAt) ?? moves.at(0))?.zoneId;
    if (batch && zoneId) seen.set(id, { id, what: isMore ? MARKS[what].more : MARKS[what].less, phenoId: batch.phenoId, zoneId, spot: spotOf(plantCode, zoneId) });
  }
  return [...seen.values()];
}

/** `of` is how many stood there, or how many zones it stood in. `elsewhere` is the same for the other zones. */
export type SpotFinding = { zoneId: string; what: string; phenoIds: string[]; of: number; elsewhere: { had: number; of: number }; spot?: number };
export type PlantFinding = { phenoId: string; what: string; zones: number; of: number };

export function findings(batches: SpotBatch[], seen: Seen[], roomTypes: ReadonlyMap<string, RoomType | undefined>): { spots: SpotFinding[]; plants: PlantFinding[] } {
  const stood = new Map<string, Set<string>>();
  for (const b of batches) {
    if (b.isSplitUndone) continue;
    for (const e of b.history) if (e.type === "moved" && e.zoneId) stood.set(e.zoneId, (stood.get(e.zoneId) ?? new Set()).add(b.phenoId));
  }
  const spots: SpotFinding[] = [];
  const plants: PlantFinding[] = [];
  for (const [what, all] of Map.groupBy(seen, (s) => s.what)) {
    for (const [zoneId, here] of Map.groupBy(all, (s) => s.zoneId)) {
      const phenoIds = [...new Set(here.map((s) => s.phenoId))];
      if (phenoIds.length < MIN_SEEN) continue;
      const of = stood.get(zoneId)?.size ?? phenoIds.length;
      // Only next to rooms for the same: nothing herms in veg.
      const others = [...stood].filter(([id]) => id !== zoneId && roomTypes.get(id) === roomTypes.get(zoneId));
      const elsewhere = {
        had: others.reduce((n, [id]) => n + new Set(all.filter((s) => s.zoneId === id).map((s) => s.phenoId)).size, 0),
        of: others.reduce((n, [, phenos]) => n + phenos.size, 0),
      };
      const spot = [...Map.groupBy(here.filter((s) => s.spot), (s) => s.spot!)].find(([, own]) => new Set(own.map((s) => s.phenoId)).size >= MIN_SEEN)?.[0];
      // As common everywhere else: then it's not this zone. One corner that keeps getting it still counts.
      if (!spot && elsewhere.of > 0 && phenoIds.length / of <= elsewhere.had / elsewhere.of) continue;
      spots.push({ zoneId, what, phenoIds, of, elsewhere, spot });
    }
    for (const [phenoId, own] of Map.groupBy(all, (s) => s.phenoId)) {
      const zones = new Set(own.map((s) => s.zoneId));
      if (zones.size < MIN_SEEN) continue;
      const types = new Set([...zones].map((id) => roomTypes.get(id)));
      plants.push({ phenoId, what, zones: zones.size, of: [...stood].filter(([id, phenos]) => phenos.has(phenoId) && types.has(roomTypes.get(id))).length });
    }
  }
  return { spots, plants };
}

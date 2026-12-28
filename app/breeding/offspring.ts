import type { Decision } from "../../db/pheno-decisions";
import { type Chart, type Corner, CORNER_NAMES, CORNERS } from "../phenos/plant-chart";

// What a cross and a parent gave (T123, T125). Plain functions. Worked out, never stored.

/** One plant grown from a cross's seeds. */
export type Offspring = { id: string; crossId: string; status: Decision; /** Cut, or decided on, so it had its chance to be kept. Not one that was only just popped. */ isGrown: boolean; chart: Chart };
export type CrossParents = { id: string; mother: string; father?: string };

/** With fewer, one lucky keeper would put a parent on top. */
export const MIN_OFFSPRING = 5;
/** Before the app says what a parent passes on: this many crosses to compare, each with this many scored. */
export const MIN_CROSSES = 3;
export const MIN_SCORED = 3;
/** Smaller differences are within what two people would score the same plant. */
const MIN_DIFFERENCE = 0.5;

export type ParentRank = { id: string; crosses: number; offspring: number; keepers: number; /** In percent. Undefined with too few offspring to rank it. */ share?: number };

/** Every parent, best first by the share of its offspring that's kept, never by how many. A self counts once. */
export function rankParents(crosses: CrossParents[], offspring: Offspring[]): ParentRank[] {
  const byCross = Map.groupBy(offspring, (o) => o.crossId);
  const ids = new Set(crosses.flatMap((c) => [c.mother, c.father ?? []].flat()));
  return [...ids]
    .map((id) => {
      const own = crosses.filter((c) => c.mother === id || c.father === id);
      const grown = own.flatMap((c) => (byCross.get(c.id) ?? []).filter((o) => o.isGrown));
      const keepers = grown.filter((o) => o.status === "keeper").length;
      return { id, crosses: own.length, offspring: grown.length, keepers, share: grown.length >= MIN_OFFSPRING ? Math.round((1000 * keepers) / grown.length) / 10 : undefined };
    })
    .sort((a, b) => (b.share ?? -1) - (a.share ?? -1) || b.offspring - a.offspring);
}

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const scoresOf = (offspring: Offspring[], corner: Corner) => offspring.flatMap((o) => o.chart.scores[corner]?.score ?? []);

/** How far apart the offspring are on each corner, widest first, where at least two are scored. */
export function spread(offspring: Offspring[]): { corner: Corner; low: number; high: number; average: number; scored: number }[] {
  return CORNERS.flatMap((corner) => {
    const scores = scoresOf(offspring, corner);
    if (scores.length < 2) return [];
    return [{ corner, low: Math.min(...scores), high: Math.max(...scores), average: Math.round(mean(scores) * 10) / 10, scored: scores.length }];
  }).sort((a, b) => b.high - b.low - (a.high - a.low));
}

export type PassedOn = { corner: Corner; isHigher: boolean; same: number; compared: number; offspring: number; text: string };

/**
 * What a parent's offspring have more or less of than those of other crosses (T125). Each of its crosses is
 * compared with crosses that share its other parent, or else with every other cross. It has to go the same
 * way in most of them, so one cross on its own says nothing. The same two parents again, e.g. on three clones
 * of the mother, is the same cross: it says nothing new about either of them.
 */
export function passesOn(parentId: string, all: CrossParents[], offspring: Offspring[]): PassedOn[] {
  const pairOf = new Map(all.map((c) => [c.id, c.father ? [c.mother, c.father].sort().join() : c.id]));
  const crosses = [...new Map(all.map((c) => [pairOf.get(c.id)!, { ...c, id: pairOf.get(c.id)! }])).values()];
  const byCross = Map.groupBy(offspring, (o) => pairOf.get(o.crossId));
  const isIts = (c: CrossParents) => c.mother === parentId || c.father === parentId;
  return CORNERS.flatMap((corner) => {
    const averages = crosses.flatMap((c) => {
      const scores = scoresOf(byCross.get(c.id) ?? [], corner);
      return scores.length >= MIN_SCORED ? [{ ...c, average: mean(scores), scored: scores.length }] : [];
    });
    const without = averages.filter((c) => !isIts(c));
    const compared = averages.filter(isIts).flatMap((c) => {
      const other = c.mother === parentId ? c.father : c.mother;
      const alike = without.filter((o) => other !== undefined && other !== parentId && (o.mother === other || o.father === other));
      const against = alike.length > 0 ? alike : without;
      return against.length > 0 ? [{ difference: c.average - mean(against.map((o) => o.average)), scored: c.scored }] : [];
    });
    if (compared.length < MIN_CROSSES) return [];
    const higher = compared.filter((c) => c.difference >= MIN_DIFFERENCE).length;
    const lower = compared.filter((c) => c.difference <= -MIN_DIFFERENCE).length;
    const same = Math.max(higher, lower);
    if (same / compared.length < 0.75) return [];
    const isHigher = higher >= lower;
    const count = compared.reduce((n, c) => n + c.scored, 0);
    return [{ corner, isHigher, same, compared: compared.length, offspring: count, text: `${CORNER_NAMES[corner]} ${isHigher ? "higher" : "lower"} than similar crosses in ${same} of ${compared.length}, ${count} offspring` }];
  });
}

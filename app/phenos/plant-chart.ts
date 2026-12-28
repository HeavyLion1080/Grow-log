import { FLOWER_ASPECTS, type RatingAspect } from "../../db/see-and-do";
import { type Corner, type CornerCounts, CORNERS, countOf } from "../../db/corners";
import { WEIGHED_AS_NAMES } from "../../db/weighed-as";
import { isUnknownStart, stagePeriods, stageStartedAt } from "../batches/day-counter";
import { isHarvest } from "../batches/batch-status";
import { smokedOf, type Smoked } from "../batches/smoke";
import { batchWeights, formatGrams } from "../batches/weights";
import { type ProfileBatch, type ProfileEvent, yieldsOf } from "./pheno-profile";

// The nine corners of a plant's chart (T308), worked out from its batches, never stored. A corner that
// wasn't scored stays empty: it never counts as 0.

export { CORNERS, type Corner };
export const CORNER_NAMES: Record<Corner, string> = {
  yield: "Yield",
  terps: "Terps",
  frost: "Frost",
  density: "Density",
  stacking: "Stacking",
  trim: "Easy trim",
  vigor: "Vigor",
  smoothness: "Smoothness",
  potency: "Potency",
};
/** Fewer than this say too little to rank a plant on all of them together. */
export const MIN_RANKED = 5;

export type CornerScore = {
  /** 1 to 10, to a tenth. */
  score: number;
  /** What it's from, e.g. "average of 2 batches". */
  from?: string;
  /** When it was given, if it's one rating. */
  at?: Date;
  /** When the flower it was in then started. */
  flower?: { startedAt: Date; isEstimated: boolean };
  isEstimated?: boolean;
  /** The smoke reviews it's from, to say how long after the dry they were (T261). */
  smoked?: Smoked[];
};
export type Chart = {
  scores: Partial<Record<Corner, CornerScore>>;
  /** What it smells like, in words. */
  smells: string[];
  /** Its weight per plant, also when it can't be compared. */
  yieldText?: string;
  /** Grams for the space it took, and for its days in flower (T324). Only of the kind of weight most of the group has. */
  rates?: Partial<Record<Rate, { value: number; text: string }>>;
  /** What counts in Overall, if it's not every corner once (T324). */
  counts?: CornerCounts;
};
export type Rate = "space" | "day";

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const tenth = (value: number) => Math.round(value * 10) / 10;

/** Which rating is on each corner. Yield and the smoke review's two are worked out apart. */
const RATED: [Corner, RatingAspect][] = [
  ["terps", "terps"],
  ["frost", "frost"],
  ["density", "density"],
  ["stacking", "stacking"],
  ["trim", "leafiness"],
  ["vigor", "vigor"],
];
/** Can be rated in veg too, but a stem rub isn't what the buds smell like. */
const ONLY_IN_FLOWER: readonly RatingAspect[] = ["terps", "leafiness", ...(FLOWER_ASPECTS as RatingAspect[])];

const BEFORE_BUDS: readonly (string | undefined)[] = [undefined, "Seedling", "Clone", "Veg"];

/** The batch's ratings of this that count, oldest first, with the flower it was in then: a plant can be revegged and flipped again. */
function ratingsOf({ history }: ProfileBatch, aspect: RatingAspect): { event: ProfileEvent; flower?: CornerScore["flower"] }[] {
  return history.flatMap((event, i) => {
    if (event.type !== "rating" || event.aspect !== aspect || event.score === null) return [];
    const until = history.slice(0, i);
    const period = stagePeriods(until).at(-1);
    if (ONLY_IN_FLOWER.includes(aspect) && BEFORE_BUDS.includes(period?.stage)) return [];
    const startedAt = period?.stage === "Flower" ? stageStartedAt(until) : undefined;
    return [{ event, flower: startedAt && { startedAt, isEstimated: period!.isEstimated } }];
  });
}

/** Everything but the yield's corner, which depends on what it's compared with. */
function ratedCorners(batches: ProfileBatch[]): Chart {
  const scores: Chart["scores"] = {};
  // By event ID, since the parts of a split share what's from before it.
  const lastOf = (aspect: RatingAspect) => [
    ...new Map(batches.flatMap((b) => ratingsOf(b, aspect).at(-1) ?? []).map((found) => [found.event.id, found])).values(),
  ];
  for (const [corner, aspect] of RATED) {
    const found = lastOf(aspect);
    if (found.length === 0) continue;
    const score = mean(found.map(({ event }) => event.score!));
    scores[corner] = {
      // Leafy buds are a long trim, so it's turned round.
      score: tenth(corner === "trim" ? 11 - score : score),
      ...(found.length === 1
        ? { at: found[0].event.occurredAt, flower: found[0].flower, isEstimated: found[0].event.isEstimated }
        : { from: `average of ${found.length} batches` }),
    };
  }
  // Every review counts, since two are often two people (T29).
  const reviews = [
    ...new Map(batches.flatMap(({ history }) => history.flatMap((e) => (e.type === "smoke_review" ? [[e.id, { ...e, smoked: smokedOf(e, history) }] as const] : [])))).values(),
  ];
  for (const corner of ["smoothness", "potency"] as const) {
    const rated = reviews.filter((e) => e.review?.[corner]);
    if (rated.length === 0) continue;
    const given = rated.map((e) => e.review![corner]!);
    scores[corner] = { score: tenth(mean(given)), smoked: rated.map((e) => e.smoked), from: given.length === 1 ? "one smoke review" : `average of ${given.length} smoke reviews` };
  }
  // The last words each batch got: a later score can come without them.
  const smells = [...new Set(batches.flatMap((b) => ratingsOf(b, "terps").findLast(({ event }) => event.detail)?.event.detail ?? []))];
  return { scores, smells };
}

/** Driest first. */
const KINDS = ["trimmed", "dry", "wet"] as const;

/** Its weights per plant, driest first. `key` is only the same for weights that compare fairly. */
function weightsOf(batches: ProfileBatch[]) {
  const yields = yieldsOf(batches);
  return KINDS.flatMap((kind) => {
    const found = yields[kind];
    if (!found) return [];
    const perPlant = found.grams / found.plants;
    const ways = found.weighedAs.map((w) => WEIGHED_AS_NAMES[w].toLowerCase());
    // A whole plant has its stems and leaves in it, also dry. Trimmed flower is always the same thing.
    // Without a wet weight, nothing says how it was cut, so it can't be compared either.
    const isKnown = batches.every((b) => {
      const { wet, dry } = batchWeights(b.history, b.startingPlantCount);
      return !(dry ?? wet) || (wet?.weighedAs.length ?? 0) > 0;
    });
    const key = kind === "trimmed" ? kind : ways.length === 1 && isKnown ? `${kind} ${ways[0]}` : undefined;
    const how = kind === "trimmed" ? "" : ways.length > 0 ? ` (cut as ${ways.join(" and ")})` : " (how it was cut isn't noted)";
    return [{ kind, key, perPlant, grams: found.grams, plants: found.plants, text: `${formatGrams(tenth(perPlant))} ${kind} a plant${how}` }];
  });
}

/**
 * The chart of each plant in a group. Yields are compared inside it, always one kind of weight at a
 * time: the driest that more than half of them have, or else the one most have. The best is a 10. `isWetFine` only in a hunt,
 * where all of them are cut about the same time.
 */
export function chartsOf(group: ProfileBatch[][], { isWetFine, counts }: { isWetFine: boolean; counts?: CornerCounts }): Chart[] {
  const weights = group.map((batches) => weightsOf(batches));
  const usable = weights.map((own) => own.filter((w) => w.key !== undefined && (isWetFine || w.kind !== "wet")));
  const byKey = Map.groupBy(usable.flat(), (w) => w.key!);
  const weighed = usable.filter((own) => own.length > 0).length;
  // One plant that never got its dry weight can't keep the rest on wet.
  const isMost = (same: unknown[]) => Number(same.length > weighed / 2);
  const dryness = ([{ kind }]: { kind: (typeof KINDS)[number] }[]) => KINDS.indexOf(kind);
  const [compared] = [...byKey.values()].sort(
    (a, b) => isMost(b) - isMost(a) || (isMost(a) ? dryness(a) - dryness(b) : b.length - a.length || dryness(a) - dryness(b)),
  );
  // One plant alone would be the best for lack of others.
  const best = compared && compared.length > 1 ? Math.max(...compared.map((w) => w.perPlant)) : 0;
  const [space, day] = [ratesOf(group, "space"), ratesOf(group, "day")];
  return group.map((batches, i) => {
    const chart = ratedCorners(batches);
    const own = best > 0 ? usable[i].find((w) => w.key === compared[0].key) : undefined;
    if (own) {
      chart.scores.yield = { score: Math.max(1, tenth((10 * own.perPlant) / best)), from: `${own.text}, against the best of ${compared.length}` };
    }
    return { ...chart, yieldText: (own ?? weights[i][0])?.text, rates: { space: space[i], day: day[i] }, counts };
  });
}

/** How long it was in flower until its first cut, as a length of time. Not known without a real start. */
function flowerDays({ history }: ProfileBatch): number | undefined {
  const flower = stagePeriods(history).findLast((p) => p.stage === "Flower" && p.end && isHarvest(p.end.type));
  if (!flower?.endedAt || flower.isEstimated || isUnknownStart(flower.start)) return undefined;
  return (+flower.endedAt - +flower.startedAt) / 86_400_000 || undefined;
}

/**
 * Each plant's grams per square foot, or per plant for each day in flower (T324), over its batches where that's
 * known. All of one kind of weight: the one most of them have, trimmed first.
 */
function ratesOf(group: ProfileBatch[][], by: Rate): ({ value: number; text: string } | undefined)[] {
  const found = group.map((batches) => {
    const sums = new Map<string, { grams: number; per: number; kind: string }>();
    for (const batch of batches) {
      const days = flowerDays(batch);
      for (const { kind, key, grams, plants } of weightsOf([batch])) {
        const per = by === "space" ? batch.space : days && days * plants;
        if (!per || !key || kind === "wet") continue;
        const sum = sums.get(key);
        sums.set(key, { kind, grams: (sum?.grams ?? 0) + grams, per: (sum?.per ?? 0) + per });
      }
    }
    return sums;
  });
  const keys = [...new Set(found.flatMap((sums) => [...sums.keys()]))];
  const having = (key: string) => found.filter((sums) => sums.has(key)).length;
  const [key] = keys.toSorted((a, b) => having(b) - having(a) || Number(b === "trimmed") - Number(a === "trimmed"));
  return found.map((sums) => {
    const sum = key === undefined ? undefined : sums.get(key);
    if (!sum) return undefined;
    const value = Math.round((sum.grams / sum.per) * 100) / 100;
    return { value, text: `${formatGrams(value)} ${sum.kind} ${by === "space" ? "a square foot" : "a plant for each day in flower"}` };
  });
}

/** The corners that count in Overall. */
export const countedCorners = (counts: CornerCounts = {}) => CORNERS.filter((c) => countOf(counts, c) > 0);

/** How many of the corners that count are scored. */
export const scoredCount = (chart: Chart) => countedCorners(chart.counts).filter((c) => chart.scores[c]).length;

/** The average of the corners that are scored, each as much as the grower lets it count. */
export function overall(chart: Chart): number | undefined {
  const given = countedCorners(chart.counts).flatMap((c) => (chart.scores[c] ? [{ score: chart.scores[c].score, count: countOf(chart.counts ?? {}, c) }] : []));
  const total = given.reduce((n, g) => n + g.count, 0);
  return total > 0 ? tenth(given.reduce((n, g) => n + g.score * g.count, 0) / total) : undefined;
}

/** What counts, in words, or undefined if every corner counts once. */
export function countsText(counts: CornerCounts): string | undefined {
  const named = (count: 0 | 2) => CORNERS.filter((c) => counts[c] === count).map((c) => CORNER_NAMES[c]).join(", ");
  const [left, double] = [named(0), named(2)];
  return [double && `${double} counts double.`, left && `Left out: ${left}.`].filter(Boolean).join(" ") || undefined;
}

/** How many corners have to be scored before it's ranked on Overall. */
export const minRanked = (counts: CornerCounts = {}) => Math.min(MIN_RANKED, countedCorners(counts).length);

export type SortBy = Corner | "overall" | Rate;
export type Rankable = { name: string; isMale: boolean; chart: Chart };

/** What it's ranked on, or undefined if it can't be: not scored, too few corners, or a male. */
export function rankScore({ chart, isMale }: Rankable, by: SortBy): number | undefined {
  if (isMale) return undefined;
  if (by === "space" || by === "day") return chart.rates?.[by]?.value;
  if (by !== "overall") return chart.scores[by]?.score;
  return scoredCount(chart) >= minRanked(chart.counts) ? overall(chart) : undefined;
}

/** Best first, with its place. The same score is the same place. What can't be ranked comes after, males last. */
export function ranked<T extends Rankable>(rows: T[], by: SortBy): { row: T; place?: number }[] {
  const sorted = rows.toSorted(
    (a, b) =>
      Number(a.isMale) - Number(b.isMale) ||
      (rankScore(b, by) ?? 0) - (rankScore(a, by) ?? 0) ||
      scoredCount(b.chart) - scoredCount(a.chart) ||
      a.name.localeCompare(b.name, "en", { numeric: true }),
  );
  return sorted.map((row) => {
    const score = rankScore(row, by);
    return { row, place: score === undefined ? undefined : sorted.findIndex((r) => rankScore(r, by) === score) + 1 };
  });
}

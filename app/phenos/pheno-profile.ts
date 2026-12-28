import { perSquareFoot } from "../batches/yield-space";
import { extractYields } from "../batches/extracts";
import type { EventType } from "../../db/event-types";
import { ASPECT_NAMES, RATING_ASPECTS, type Aspect } from "../../db/see-and-do";
import { SMOKE_ASPECTS, SMOKE_NAMES, type SmokeScores } from "../../db/smoke-review";
import { WEIGHED_AS, WEIGHED_AS_NAMES, type WeighedAs } from "../../db/weighed-as";
import { daysBetween, type Clock } from "../batches/day-counter";
import { finishedWeights } from "../batches/dry";
import { dayIn } from "../batches/event-time";
import { daysToSprout, pistilDays, stretch, toInches } from "../batches/growth";
import { bagAppeal, curedText, smokedOf } from "../batches/smoke";
import { rooting, stageLengths } from "../batches/stage-lengths";
import { batchWeights, formatGrams } from "../batches/weights";

// What a pheno does, worked out from all its batches (T30), never stored. In the browser, since days
// follow the device.

export type ProfileEvent = {
  id: string;
  type: EventType;
  occurredAt: Date;
  isEstimated: boolean;
  notes: string | null;
  lossCount: number | null;
  weightGrams: number | null;
  weighedAs: WeighedAs | null;
  trimGrams: number | null;
  larfGrams: number | null;
  outGrams?: number | null;
  heightCm: number | null;
  aspect: Aspect | null;
  detail: string | null;
  score: number | null;
  review: SmokeScores | null;
};

/** `history` is what counts on it, oldest first, with the events from before a split. */
export type ProfileBatch = {
  id: string;
  startingPlantCount: number;
  isAutoflower: boolean;
  isMother: boolean;
  /** Its share of the table it was cut from, in square feet, if that has a size (T128). */
  space?: number;
  history: ProfileEvent[];
};

export type Row = {
  key: string;
  name: string;
  value: string;
  isEstimated: boolean;
  /** What it's from, e.g. "average of 3". */
  from?: string;
  tags?: string[];
};

/** Heights at least this many days apart say how fast it grew. */
const GROWTH_DAYS = 5;

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const round = (value: number, digits = 1) => String(Math.round(value * 10 ** digits) / 10 ** digits);
const counted = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

type Value = { key: string; value: number; isEstimated: boolean };

/** The batch's own numbers. `key` is the same for events its split's other parts share. */
function valuesOf({ history, isAutoflower, isMother }: ProfileBatch, clock: Clock) {
  const { timeZone } = clock;
  const all: Record<string, Value[]> = {};
  const add = (name: string, key: string, value: number | undefined, isEstimated: boolean) => {
    if (value !== undefined) (all[name] ??= []).push({ key, value, isEstimated });
  };
  const idOf = (type: EventType) => history.find((e) => e.type === type)?.id ?? "";
  // By ID, not by time: two batches of their own can have the same dates.
  const idAt = (time: Date, isIt: (e: ProfileEvent) => boolean = () => true) =>
    history.find((e) => +e.occurredAt === +time && isIt(e))?.id;

  const roots = rooting(history, timeZone);
  add("root", idOf("rooted"), roots?.days, roots?.isEstimated ?? false);
  const sprouting = daysToSprout(history, timeZone);
  add("sprout", idOf("sprouted"), sprouting?.days, sprouting?.isEstimated ?? false);

  stageLengths(history, clock).forEach((length, i, lengths) => {
    const { stages, start, endedAt, days, isEstimated } = length;
    // Only what ended with the next stage, and wasn't combined with one that was never logged.
    const isFollowedBy = (stage: string) =>
      endedAt !== undefined && lengths[i + 1]?.stages[0] === stage && +lengths[i + 1].start.occurredAt === +endedAt;
    if (stages.length > 1 || endedAt === undefined) return;
    const [startType, endType] = [start.type, lengths[i + 1]?.start.type];
    const key = `${idAt(start.occurredAt, (e) => e.type === startType)}-${idAt(endedAt, (e) => e.type === endType)}`;
    // Mothers sit in veg for months and are cut back for clones.
    if (stages[0] === "Veg" && isFollowedBy("Flower") && !isMother) {
      add("veg", key, days, isEstimated);
      const [from, to] = [dayIn(timeZone, start.occurredAt), dayIn(timeZone, endedAt)];
      const heights = history.filter((e) => {
        const day = dayIn(timeZone, e.occurredAt);
        // The day of the flip too, since that's when most are measured.
        return e.type === "height" && e.heightCm !== null && day >= from && day <= to;
      });
      const [first, last] = [heights.at(0), heights.at(-1)];
      if (first && last) {
        const apart = daysBetween(dayIn(timeZone, first.occurredAt), dayIn(timeZone, last.occurredAt));
        if (apart >= GROWTH_DAYS) {
          add("growth", `${first.id}-${last.id}`, (toInches(last.heightCm! - first.heightCm!) / apart) * 7, first.isEstimated || last.isEstimated);
        }
      }
    }
    if (stages[0] === "Flower" && (isFollowedBy("Drying") || isFollowedBy("Frozen"))) add("flower", key, days, isEstimated);
  });

  if (!isAutoflower) {
    // One for each first pistils event, in the same order.
    const logged = history.filter((e) => e.type === "first_pistils");
    pistilDays(history, timeZone).forEach((p, i) => add("pistils", logged[i].id, p.days, p.isEstimated));
  }
  const stretched = stretch(history, timeZone);
  if (stretched?.ratio !== undefined && !stretched.isSoFar) {
    const { from, to } = stretched;
    add("stretch", [from!, to!].map((h) => idAt(h.occurredAt, (e) => e.heightCm === h.cm)).join("-"), stretched.ratio, stretched.isEstimated);
  }
  // Averaged on the batch first, so one that's rated often doesn't count for more.
  const scored = history.filter((e) => (e.type === "rating" || e.type === "follow_up") && e.score !== null);
  const nameOf = (e: ProfileEvent) => (e.type === "rating" ? e.aspect! : "response");
  for (const name of new Set(scored.map(nameOf))) {
    const events = scored.filter((e) => nameOf(e) === name);
    add(name, events.map((e) => e.id).join(), mean(events.map((e) => e.score!)), events.some((e) => e.isEstimated));
  }
  const reviews = history.filter((e) => e.type === "smoke_review");
  for (const aspect of SMOKE_ASPECTS) {
    const rated = reviews.filter((e) => e.review?.[aspect]);
    if (rated.length === 0) continue;
    add(`smoke-${aspect}`, rated.map((e) => e.id).join(), mean(rated.map((e) => e.review![aspect]!)), false);
  }
  const appeals = reviews.flatMap((e) => bagAppeal(e.review) ?? []);
  if (appeals.length > 0) add("smoke-bag", reviews.filter((e) => bagAppeal(e.review)).map((e) => e.id).join(), mean(appeals.map((a) => a.score)), false);
  return all;
}

/** False while something cut later is still drying, e.g. the lowers after the tops: more weight is coming. */
function isDried(history: ProfileEvent[]): boolean {
  const last = (type: EventType) => history.findLastIndex((e) => e.type === type);
  return last("dry_done") > last("harvested");
}

/** Weights and plants of the batches that have them, added up: grams per plant, however big each was. */
type PerPlant = { grams: number; plants: number; batches: number; weighedAs: WeighedAs[] };

/**
 * Dry and trimmed flower and the wet weight, each only from batches where that weight is complete. Never
 * one number, since a dry weight can still have stems and leaf in it. Wet is only for a hunt's ranking (T308).
 */
export function yieldsOf(batches: Pick<ProfileBatch, "history" | "startingPlantCount">[]): { trimmed?: PerPlant; dry?: PerPlant; wet?: PerPlant; frozen?: PerPlant } {
  const add = (sum: PerPlant | undefined, grams: number, plants: number, weighedAs: WeighedAs[]): PerPlant => ({
    grams: (sum?.grams ?? 0) + grams,
    plants: (sum?.plants ?? 0) + plants,
    batches: (sum?.batches ?? 0) + 1,
    weighedAs: [...new Set([...(sum?.weighedAs ?? []), ...weighedAs])],
  });
  const yields: ReturnType<typeof yieldsOf> = {};
  for (const { history, startingPlantCount } of batches) {
    const { wet, dry, frozen } = batchWeights(history, startingPlantCount);
    // Kept fresh frozen (T127) has its own number, and one that's part frozen, part dried has none.
    if (frozen) {
      if (!wet && frozen.plants > 0 && frozen.weighed === frozen.events) yields.frozen = add(yields.frozen, frozen.grams, frozen.plants, frozen.weighedAs);
      continue;
    }
    const { trimmed } = finishedWeights(history, startingPlantCount);
    const weighedAs = wet?.weighedAs ?? [];
    // Its own plants: one can be lost while it hangs.
    if (wet && wet.plants > 0 && wet.weighed === wet.events) yields.wet = add(yields.wet, wet.grams, wet.plants, weighedAs);
    const plants = (dry ?? wet)?.plants ?? 0;
    if (plants === 0) continue;
    if (trimmed?.isComplete) yields.trimmed = add(yields.trimmed, trimmed.grams, plants, weighedAs);
    if (dry && dry.weighed === dry.events && isDried(history)) yields.dry = add(yields.dry, dry.grams, plants, weighedAs);
  }
  return yields;
}

const days = (v: number) => `${round(v)} ${round(v) === "1" ? "day" : "days"}`;
const outOfTen = (v: number) => `${round(v)} of 10`;
const MEASURES: { key: string; name: string; write: (value: number) => string }[] = [
  { key: "root", name: "Days to root", write: days },
  { key: "sprout", name: "Days to sprout", write: days },
  { key: "veg", name: "Days in veg", write: days },
  { key: "growth", name: "Growth in veg", write: (v) => `${round(v)} in a week` },
  { key: "pistils", name: "Flip to first pistils", write: days },
  { key: "flower", name: "Days in flower", write: days },
  { key: "stretch", name: "Stretch ratio", write: (v) => `${v.toFixed(2)}x` },
];
const YIELDS = [
  ["trimmed", "Trimmed weight per plant"],
  ["dry", "Dry weight per plant"],
  ["frozen", "Fresh frozen weight per plant"],
] as const;
const shareName = (way: WeighedAs) => `Dry share of the wet weight (${WEIGHED_AS_NAMES[way].toLowerCase()})`;
const RATINGS = [
  // Amber is a percent on one day, so an average says nothing.
  ...RATING_ASPECTS.filter((a) => a !== "amber").map((a) => ({ key: a as string, name: ASPECT_NAMES[a], write: outOfTen })),
  { key: "response", name: "Response to training", write: outOfTen },
  // Worked out from the look of the bud, so older reviews and new ones have one number in common (T313).
  { key: "smoke-bag", name: "Smoke: bag appeal", write: outOfTen },
  // Named apart from the living plant's terps.
  ...SMOKE_ASPECTS.map((a) => ({ key: `smoke-${a}`, name: `Smoke: ${SMOKE_NAMES[a][0].toLowerCase()}${SMOKE_NAMES[a].slice(1)}`, write: outOfTen })),
];

/** "3 reviews, 6 to 30 days after dry", or undefined if the measure isn't from smoke reviews (T261). */
function smokedText(batches: ProfileBatch[], key: string, timeZone: string): string | undefined {
  if (!key.startsWith("smoke-")) return undefined;
  const aspect = SMOKE_ASPECTS.find((a) => key === `smoke-${a}`);
  // By ID, since the parts of a split share the ones from before it.
  const smoked = new Map(
    batches.flatMap(({ history }) =>
      history.flatMap((e) => (e.type === "smoke_review" && (aspect ? e.review?.[aspect] : bagAppeal(e.review)) ? [[e.id, smokedOf(e, history)] as const] : [])),
    ),
  );
  return `${counted(smoked.size, "review")}, ${curedText([...smoked.values()], timeZone)}`;
}

/** Every measure the pheno has, in the order they're always shown. One with nothing is left out. */
export function profileRows(batches: ProfileBatch[], clock: Clock): Row[] {
  const values = new Map<string, Map<string, Value>>();
  for (const batch of batches) {
    for (const [name, found] of Object.entries(valuesOf(batch, clock))) {
      const seen = values.get(name) ?? new Map<string, Value>();
      for (const v of found) seen.set(v.key, v);
      values.set(name, seen);
    }
  }
  const average = (measures: typeof MEASURES) =>
    measures.flatMap(({ key, name, write }): Row[] => {
      const found = [...(values.get(key)?.values() ?? [])];
      if (found.length === 0) return [];
      return [
        {
          key,
          name,
          value: write(mean(found.map((v) => v.value))),
          isEstimated: found.some((v) => v.isEstimated),
          from: smokedText(batches, key, clock.timeZone) ?? (found.length === 1 ? "measured once" : `average of ${found.length}`),
        },
      ];
    });

  const rows = average(MEASURES);
  const yields = yieldsOf(batches);
  for (const [key, name] of YIELDS) {
    const grown = yields[key];
    if (!grown) continue;
    rows.push({
      key,
      name,
      value: formatGrams(Math.round((grown.grams / grown.plants) * 10) / 10),
      isEstimated: false,
      from: `${counted(grown.plants, "plant")} in ${counted(grown.batches, "batch", "batches")}`,
      // Explains a big drop from wet to dry.
      tags: grown.weighedAs.map((w) => `Wet: ${WEIGHED_AS_NAMES[w].toLowerCase()}`),
    });
  }
  for (const { key, name, text } of perSquareFoot(batches)) {
    rows.push({ key: `space-${key}`, name: `${name} per square foot`, value: text.replace(" a square foot", ""), isEstimated: false });
  }
  // Only a harvested batch is washed, and that's never split, so no wash counts twice.
  for (const made of extractYields(batches.flatMap((b) => b.history))) {
    rows.push({ key: `${made.type}-${made.from}`, name: made.name, value: made.percent, isEstimated: false, from: `${formatGrams(made.made)} from ${formatGrams(made.grams)}` });
  }
  // Whole plants dry down to a smaller share than buds, so each way of weighing has its own.
  for (const way of WEIGHED_AS) {
    const shares = batches.flatMap((b) => {
      const { wet, dryShare } = batchWeights(b.history, b.startingPlantCount);
      return dryShare !== undefined && isDried(b.history) && wet?.weighedAs.join() === way ? [dryShare] : [];
    });
    if (shares.length === 0) continue;
    rows.push({
      key: `share-${way}`,
      name: shareName(way),
      value: `${round(mean(shares), 0)}%`,
      isEstimated: false,
      from: counted(shares.length, "batch", "batches"),
    });
  }
  rows.push(...average(RATINGS));

  const herms = batches.filter((b) => b.history.some((e) => e.type === "herm")).length;
  if (herms > 0) {
    // Batches split from one share its start, and a herm from before the split shows on each.
    const isAnySplit = new Set(batches.map((b) => b.history.at(0)?.id)).size < batches.length;
    rows.push({
      key: "herm",
      name: "Hermed",
      value: `${herms} of ${counted(batches.length, "batch", "batches")}`,
      isEstimated: false,
      from: isAnySplit ? "each part of a split counted" : undefined,
    });
  }
  const problems = new Map<string, Set<string>>();
  for (const e of batches.flatMap((b) => b.history)) {
    if (e.type !== "problem" || !e.detail) continue;
    problems.set(e.detail, (problems.get(e.detail) ?? new Set()).add(e.id));
  }
  if (problems.size > 0) {
    rows.push({
      key: "problems",
      name: "Problems",
      value: [...problems]
        .map(([name, ids]) => (ids.size > 1 ? `${name} (${ids.size} times)` : name))
        .sort((a, b) => a.localeCompare(b, "en"))
        .join(", "),
      isEstimated: false,
    });
  }
  return rows;
}

/** The measures of several phenos next to each other: every one that any of them has. */
export function compareRows(profiles: Row[][]): { key: string; name: string; cells: (Row | undefined)[] }[] {
  const names = new Map(profiles.flat().map((r) => [r.key, r.name]));
  const order = [...MEASURES.map((m) => m.key), ...YIELDS.map(([key]) => key), "space-trimmed", "space-dry", "space-washed", "space-pressed", "washed-fresh_frozen", "washed-dried", "pressed-hash", "pressed-flower", ...WEIGHED_AS.map((w) => `share-${w}`), ...RATINGS.map((r) => r.key), "herm", "problems"];
  return order
    .filter((key) => names.has(key))
    .map((key) => ({ key, name: names.get(key)!, cells: profiles.map((rows) => rows.find((r) => r.key === key)) }));
}

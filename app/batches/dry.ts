import { isHarvest } from "./batch-status";
import { isExtract } from "./extracts";
import type { EventType } from "../../db/event-types";
import { JUDGED_BY, MAX_DETAIL, type Aspect, type JudgedBy } from "../../db/see-and-do";
import { dayIn } from "./event-time";
import { formatCalendarDay } from "./format-day";
import { batchWeights, formatGrams, parseWeight } from "./weights";

// What's weighed after the harvest: samples during the dry (T88), then the trimmed flower, trim and
// larf, and the flower after the cure (T81). Also how dry done was judged (T89). The wet and dry
// weight are in weights.ts, and none of these ever change them. Smoke reviews (T29) keep the same place after
// the harvest, but what they say is in smoke.ts.

export const DRY_WEIGHTS = ["sample_weight", "trimmed", "cured"] as const;
export type DryWeight = (typeof DRY_WEIGHTS)[number];
export function isDryWeight(type: unknown): type is DryWeight {
  return DRY_WEIGHTS.some((t) => t === type);
}

/** What only a harvested batch has: these weights, a smoke review (T29), and its jars (T314). */
export function isAfterHarvest(type: EventType): boolean {
  return isDryWeight(type) || type === "smoke_review" || type === "jar";
}
const afterHarvestName = (e: { type: EventType }) => (e.type === "smoke_review" ? "smoke review" : e.type === "jar" ? "jar entry" : "sample, trimmed or cured weight");

type DryEvent = {
  type: EventType;
  occurredAt: Date;
  weightGrams?: number | null;
  trimGrams?: number | null;
  larfGrams?: number | null;
  meterReading?: number | null;
  aspect?: Aspect | null;
  detail?: string | null;
};

// ---- What's on the timeline ----

/** What one of these events says, e.g. "Trimmed flower, 410 g (14.5 oz), trim 80 g (2.82 oz)". */
export function dryTitle(e: Omit<DryEvent, "occurredAt">): string | undefined {
  if (!isDryWeight(e.type) || e.weightGrams == null) return undefined;
  const weight = formatGrams(e.weightGrams);
  if (e.type === "sample_weight") return `Sample${e.detail ? ` "${e.detail}"` : ""}, ${weight}`;
  if (e.type === "cured") return `After the cure, ${weight}`;
  return [
    `Trimmed flower, ${weight}`,
    e.trimGrams != null && `trim ${formatGrams(e.trimGrams)}`,
    e.larfGrams != null && `larf ${formatGrams(e.larfGrams)}`,
    e.aspect === "more" && "more to trim later",
  ]
    .filter(Boolean)
    .join(", ");
}

const isJudgedBy = (aspect: unknown): aspect is JudgedBy => typeof aspect === "string" && Object.hasOwn(JUDGED_BY, aspect);

/** How a dry done was judged, e.g. "Stem snap" or "Water activity 0.58". */
export function judgedText(e: Pick<DryEvent, "type" | "aspect" | "meterReading">): string | undefined {
  if (e.type !== "dry_done" || !isJudgedBy(e.aspect)) return undefined;
  const name = JUDGED_BY[e.aspect];
  if (e.meterReading == null) return name;
  return `${name} ${e.meterReading}${e.aspect === "moisture_meter" ? "%" : ""}`;
}

// ---- What the batch page shows ----

/** To a tenth of a gram, so 0.1 + 0.2 is 0.3. */
const sum = (grams: (number | null | undefined)[]) =>
  grams.reduce<number>((total, g) => total + Math.round((g ?? 0) * 10), 0) / 10;
const percent = (part: number, whole: number) => Math.round((part / whole) * 100);

export type Sample = {
  /** Undefined if it wasn't named. */
  name?: string;
  /** Oldest first. How much of the first weight was gone by then, as a percent. */
  weights: { occurredAt: Date; isEstimated: boolean; grams: number; lost?: number }[];
};

/**
 * Each sample followed since the batch was last in flower, so tops and lowers cut on different days
 * count as one dry. "branch 1" is the same sample as "Branch 1". Oldest first.
 */
export function samplesOf(history: (DryEvent & { isEstimated: boolean })[]): Sample[] {
  const flower = history.findLastIndex((e) => ["to_veg", "flipped", "flowering"].includes(e.type));
  const samples = new Map<string, Sample>();
  for (const e of history.slice(flower + 1)) {
    if (e.type !== "sample_weight" || e.weightGrams == null) continue;
    const key = (e.detail ?? "").toLowerCase();
    const sample = samples.get(key) ?? { weights: [] };
    const first = sample.weights.at(0);
    sample.name = e.detail ?? undefined;
    sample.weights.push({
      occurredAt: e.occurredAt,
      isEstimated: e.isEstimated,
      grams: e.weightGrams,
      lost: first && percent(first.grams - e.weightGrams, first.grams),
    });
    samples.set(key, sample);
  }
  return [...samples.values()];
}

/**
 * The trimmed flower, trim and larf added up, and the weight after the cure. Shares are only there
 * once the trim is finished and nothing was cut or dried since (lowers can come after tops), and only next to weights that are complete, so they compare the same
 * plants. `history` is what counts, oldest first, like for `batchWeights`.
 */
export function finishedWeights(history: (DryEvent & Parameters<typeof batchWeights>[0][number])[], plants: number) {
  const { wet, dry } = batchWeights(history, plants);
  const trims = history.filter((e) => e.type === "trimmed");
  const last = trims.at(-1);
  const isDone = last !== undefined && last.aspect !== "more";
  // On one day either can be logged first, so only a later day counts. No time zone on the server.
  const isDoneSince = isDone && !history.some((e) => isCut(e) && +e.occurredAt - +last.occurredAt > 43_200_000);
  const isDryWeighed = dry !== undefined && dry.weighed === dry.events;
  const count = (dry ?? wet)?.plants ?? 0;
  const grams = sum(trims.map((e) => e.weightGrams));
  const trimmed = last && {
    grams,
    isDone,
    /** Finished, and nothing was cut or dried since. */
    isComplete: isDoneSince,
    sessions: trims.length,
    trim: sum(trims.map((e) => e.trimGrams)) || undefined,
    larf: sum(trims.map((e) => e.larfGrams)) || undefined,
    ofDry: isDoneSince && isDryWeighed ? percent(grams, dry.grams) : undefined,
    perPlant: isDoneSince && count > 1 ? Math.round((grams / count) * 10) / 10 : undefined,
  };
  const curedAt = history.findLastIndex((e) => e.type === "cured");
  const cured = curedAt < 0 ? undefined : {
    grams: history[curedAt].weightGrams!,
    // More trimmed after it wasn't in it.
    ofTrimmed: isDoneSince && history.indexOf(last) < curedAt ? percent(history[curedAt].weightGrams!, grams) : undefined,
  };
  return { trimmed, cured };
}

// ---- What the server checks ----

const isCut = (e: { type: EventType }) => e.type === "harvested" || e.type === "dry_done";

const startsAgain = (e: { type: EventType }) => e.type === "to_veg" || e.type === "flipped" || e.type === "flowering";

/**
 * The harvest or dry done that something from after the harvest is about: one by that day, with no veg or
 * flower stage started in between, since a batch grown on again needs its next harvest first (T254).
 * Without a time zone, like on the server when a page loads, only a full day apart counts.
 */
function cutBefore(all: DryEvent[], at: { occurredAt: Date } | string, timeZone?: string): DryEvent | undefined {
  /** Above 0 if `e` is from an earlier day. */
  const daysBefore = (e: DryEvent) => {
    if (typeof at !== "string" && !timeZone) return Math.trunc((+at.occurredAt - +e.occurredAt) / 86_400_000);
    const day = typeof at === "string" ? at : dayIn(timeZone!, at.occurredAt);
    const own = dayIn(timeZone!, e.occurredAt);
    return own < day ? 1 : own > day ? -1 : 0;
  };
  const since = all.findLastIndex((e) => startsAgain(e) && daysBefore(e) > 0);
  return all.slice(since + 1).find((e) => isCut(e) && daysBefore(e) >= 0);
}

/** Why one of these can't go on this day: only a harvested batch has them. `others` are its other events, oldest first. */
export function beforeHarvestError(others: DryEvent[], day: string, timeZone: string): string | undefined {
  if (cutBefore(others, day, timeZone)) return undefined;
  const cut = others.find(isCut);
  if (!cut && others.some((e) => e.type === "frozen")) return "This batch went into the freezer fresh, so it has no dried flower.";
  if (!cut) return "This batch has no harvest yet. Log that first.";
  const cutDay = dayIn(timeZone, cut.occurredAt);
  return day < cutDay
    ? `This batch was harvested on ${formatCalendarDay(cutDay)}. Pick that day or later.`
    : "This batch went back to growing after its harvest. Log its next harvest first.";
}

/** Why a wash or press can't go on this day (T126): the plants have to be cut first, to dry or for the freezer. */
export function beforeCutError(others: DryEvent[], day: string, timeZone: string): string | undefined {
  const cut = others.find((e) => isHarvest(e.type));
  if (!cut) return "This batch has no harvest yet. Log that first.";
  const cutDay = dayIn(timeZone, cut.occurredAt);
  return day < cutDay ? `This batch was harvested on ${formatCalendarDay(cutDay)}. Pick that day or later.` : undefined;
}

/**
 * Why a harvest or dry done can't be undone: weights and smoke reviews from after it would be from before the harvest,
 * or on a batch without one. `active` is what counts on the batch, oldest first.
 */
export function leftBehindError(active: (DryEvent & { id: string })[], undone: { id: string }, timeZone?: string): string | undefined {
  const event = active.find((e) => e.id === undone.id);
  // What was washed or pressed was cut first (T126).
  if (event && isHarvest(event.type) && active.some((e) => isExtract(e.type)) && !active.some((e) => e !== event && isHarvest(e.type))) {
    return "The batch has a wash or press from after it. Undo that first.";
  }
  if (!event || !isCut(event)) return undefined;
  const without = active.filter((e) => e.id !== undone.id);
  const left = active.find((e) => isAfterHarvest(e.type) && cutBefore(active, e, timeZone) && !cutBefore(without, e, timeZone));
  return left && `The batch has a ${afterHarvestName(left)} from after it. Undo that first.`;
}

/** Why a harvest or dry done can't move to this day: it would pass a weight or smoke review from after it. `others` are its other events. */
export function passesWeightError(others: DryEvent[], day: string, timeZone: string): string | undefined {
  const dayOf = (e: DryEvent) => dayIn(timeZone, e.occurredAt);
  const left = others.find(
    (e) =>
      isAfterHarvest(e.type) &&
      !cutBefore(others, e, timeZone) &&
      (day > dayOf(e) || others.some((f) => startsAgain(f) && dayOf(f) > day && dayOf(f) < dayOf(e))),
  );
  if (!left) return undefined;
  return `The batch has a ${afterHarvestName(left)} from ${formatCalendarDay(dayOf(left))}. Pick that day or earlier, or fix that date first.`;
}

/**
 * Asks about a weight that can't be right next to the others, e.g. a tub that wasn't tared: more came
 * out of the trim than went in, or it got heavier in the cure.
 */
export function heavierWarning(
  history: (DryEvent & Parameters<typeof batchWeights>[0][number])[],
  plants: number,
  type: DryWeight,
  fields: DryFields,
): string | undefined {
  const grams = fields.weightGrams!;
  if (type === "trimmed") {
    const { dry } = batchWeights(history, plants);
    if (!dry || dry.weighed < dry.events) return undefined;
    const all = [fields, ...history.filter((e) => e.type === "trimmed")];
    const total = sum(all.flatMap((e) => [e.weightGrams, e.trimGrams, e.larfGrams]));
    return total > dry.grams
      ? `That makes ${formatGrams(total)} of flower, trim and larf, more than the dry weight of ${formatGrams(dry.grams)}.`
      : undefined;
  }
  if (type !== "cured") return undefined;
  const { trimmed } = finishedWeights(history, plants);
  return trimmed?.isDone && grams > trimmed.grams
    ? `That's more than the trimmed weight of ${formatGrams(trimmed.grams)}.`
    : undefined;
}

// ---- Reading the forms ----

export type DryFields = {
  weightGrams?: number;
  trimGrams?: number | null;
  larfGrams?: number | null;
  /** Washes and presses only (T126): what came out. */
  outGrams?: number | null;
  meterReading?: number | null;
  aspect?: Aspect | null;
  detail?: string | null;
};
type Read = { value: DryFields; error?: undefined } | { value?: undefined; error: string };

/** The number on the meter. Water activity goes from 0 to 1, moisture is a percent. */
function readMeter(text: string, by: JudgedBy): { value: number | null; error?: undefined } | { error: string } {
  const typed = text.trim().replace(",", ".");
  if (!typed) return { value: null };
  const most = by === "water_activity" ? 1 : 100;
  const value = /^\d*\.?\d{1,3}$/.test(typed) ? Number(typed) : NaN;
  if (value > 0 && value <= most) return { value };
  return {
    error:
      by === "water_activity"
        ? "Water activity is a number between 0 and 1, e.g. 0.58."
        : "Moisture is a percent between 0 and 100, e.g. 11.5.",
  };
}

/** What a dry done's judging, or one of the weights here, says. Nothing for any other event. */
export function readDry(type: unknown, get: (name: string) => string): Read {
  if (type === "dry_done") {
    const by = get("judgedBy");
    if (!by) return { value: { aspect: null, meterReading: null } };
    if (!isJudgedBy(by)) return { error: "Pick how it was judged." };
    if (by !== "water_activity" && by !== "moisture_meter") return { value: { aspect: by, meterReading: null } };
    const reading = readMeter(get("meterReading"), by);
    return reading.error !== undefined ? { error: reading.error } : { value: { aspect: by, meterReading: reading.value } };
  }
  if (!isDryWeight(type)) return { value: {} };

  const weight = parseWeight(get("dryWeight"));
  if (weight.error !== undefined) return { error: weight.error };
  if (weight.grams === null) return { error: "Type the weight in grams." };
  if (type === "cured") return { value: { weightGrams: weight.grams } };
  if (type === "sample_weight") {
    const detail = get("sample").trim().replace(/\s+/g, " ");
    if (detail.length > MAX_DETAIL) return { error: `The name can't be longer than ${MAX_DETAIL} characters.` };
    return { value: { weightGrams: weight.grams, detail: detail || null } };
  }
  const trim = parseWeight(get("trim"));
  if (trim.error !== undefined) return { error: `Trim: ${trim.error}` };
  const larf = parseWeight(get("larf"));
  if (larf.error !== undefined) return { error: `Larf: ${larf.error}` };
  return {
    value: {
      weightGrams: weight.grams,
      trimGrams: trim.grams,
      larfGrams: larf.grams,
      aspect: get("moreToTrim") === "on" ? "more" : null,
    },
  };
}

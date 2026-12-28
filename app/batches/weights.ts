import type { EventType } from "@/db/event-types";
import { isWeighedAs, type WeighedAs } from "../../db/weighed-as";
import { MAX_WEIGHT_GRAMS } from "./limits";

// Harvest and dry weights (T28). Shared by the forms (browser) and the server actions. A weight is
// the whole batch's, saved on its harvested or dry done event (`weight_grams`), and optional.

export type WeightType = "harvested" | "frozen" | "dry_done";

export function isWeightType(type: unknown): type is WeightType {
  return type === "harvested" || type === "frozen" || type === "dry_done";
}

/** What the weight box is called on each form. */
export const WEIGHT_LABELS: Record<WeightType, string> = {
  harvested: "Wet weight",
  frozen: "Fresh frozen weight",
  dry_done: "Dry weight (end of dry)",
};

/**
 * Reads a weight typed in grams. Empty is null, since a weight is optional. A comma works as the
 * decimal point too. At most 1 decimal, above 0 and up to MAX_WEIGHT_GRAMS, like the database.
 */
export function parseWeight(raw: string): { grams: number | null; error?: undefined } | { error: string } {
  const text = raw.trim().replace(",", ".");
  if (!text) return { grams: null };
  if (!/^\d+(\.\d)?$/.test(text)) {
    return { error: "Type the weight in grams, as a number with at most 1 decimal, e.g. 452.5." };
  }
  const grams = Number(text);
  if (grams <= 0) return { error: "The weight has to be more than 0 g." };
  if (grams > MAX_WEIGHT_GRAMS) {
    return { error: `The weight can't be more than ${formatGrams(MAX_WEIGHT_GRAMS)}.` };
  }
  return { grams };
}

/**
 * How a harvest was weighed: needed on a weighed harvest, and nothing else takes one, like the
 * database (events_weighed_as_on_weighed_harvest).
 */
export function readWeighedAs(
  type: WeightType,
  grams: number | null,
  raw: unknown,
): { weighedAs: WeighedAs | null; error?: undefined } | { error: string } {
  if (type === "dry_done" || grams === null) return { weighedAs: null };
  if (!isWeighedAs(raw)) return { error: "Pick how the plant was weighed." };
  return { weighedAs: raw };
}

/** "452 g (15.9 oz)" or "1,240.5 g (43.8 oz)": grams, then ounces (T83). */
export function formatGrams(grams: number): string {
  return `${grams.toLocaleString("en-US", { maximumFractionDigits: 1 })} g (${formatOunces(grams)})`;
}

/** Ounces in a gram (T83). Weights are saved in grams only, and shown in ounces too. */
export const GRAMS_PER_OUNCE = 28.349523125;

/**
 * A weight in ounces, never stored (T83): 2 decimals under 10 oz, 1 from there, e.g. "0.12 oz",
 * "16 oz" or "70.5 oz". "under 0.01 oz" for a few tenths of a gram, rather than "0 oz".
 */
export function formatOunces(grams: number): string {
  const ounces = grams / GRAMS_PER_OUNCE;
  if (ounces < 0.005) return "under 0.01 oz";
  // Rounded once, so 70.548 is 70.5, not 70.55 and then 70.6. What rounds to 10 has 1 decimal.
  const digits = ounces >= 9.995 ? 1 : 2;
  return `${ounces.toLocaleString("en-US", { maximumFractionDigits: digits })} oz`;
}

/** "= 16 oz" for a weight being typed in grams, or empty while it isn't one yet (T83). */
export function typedOunces(raw: string): string {
  const weight = parseWeight(raw);
  return weight.error === undefined && weight.grams !== null ? `= ${formatOunces(weight.grams)}` : "";
}

type WeighedEvent = {
  type: EventType;
  weightGrams: number | null;
  weighedAs?: WeighedAs | null;
  lossCount: number | null;
};

export type Weight = {
  /** Every weight of this kind added up, e.g. tops and lowers harvested on different days. */
  grams: number;
  /** How many of these events the batch has, and how many have a weight. */
  events: number;
  weighed: number;
  /** Plants left when the first one was logged: losses after it don't change it. */
  plants: number;
  /** Only with more than one plant, and only if every one of these events was weighed. */
  perPlant?: number;
  /** How the weighed harvests were weighed, each way once, in the order first used. */
  weighedAs: WeighedAs[];
};

/**
 * The batch's wet and dry weight, and how much of the wet weight was left once dry, as a whole
 * percent. The share is left out unless both are fully weighed and no plants were lost in between,
 * so it always compares the same plants. `history` is every event that still counts, oldest first,
 * with the history from before a split.
 */
export function batchWeights(history: WeighedEvent[], startingPlantCount: number) {
  const weightOf = (type: WeightType): Weight | undefined => {
    const found = history.filter((e) => e.type === type);
    if (found.length === 0) return undefined;
    const lostBefore = history
      .slice(0, history.indexOf(found[0]))
      .reduce((sum, e) => sum + (e.lossCount ?? 0), 0);
    const weights = found.flatMap((e) => (e.weightGrams === null ? [] : [e.weightGrams]));
    // Added in tenths, so 0.1 + 0.2 doesn't come out as 0.30000000000000004.
    const grams = weights.reduce((sum, g) => sum + Math.round(g * 10), 0) / 10;
    const plants = Math.max(0, startingPlantCount - lostBefore);
    const isComplete = weights.length === found.length;
    return {
      grams,
      events: found.length,
      weighed: weights.length,
      plants,
      perPlant: isComplete && plants > 1 ? Math.round((grams / plants) * 10) / 10 : undefined,
      weighedAs: [...new Set(found.flatMap((e) => (e.weighedAs ? [e.weighedAs] : [])))],
    };
  };

  const frozen = weightOf("frozen");
  // Tops dried and the rest frozen (T127): neither is what a whole plant gives.
  const partOf = (type: WeightType) => {
    const weight = weightOf(type);
    return weight && (frozen ? { ...weight, perPlant: undefined } : weight);
  };
  const wet = partOf("harvested");
  const dry = partOf("dry_done");
  if (frozen && wet) frozen.perPlant = undefined;
  const isComparable =
    wet && dry && wet.weighed === wet.events && dry.weighed === dry.events && wet.plants === dry.plants;
  const dryShare = isComparable && wet.grams > 0 ? Math.round((dry.grams / wet.grams) * 100) : undefined;
  return { wet, dry, frozen, dryShare };
}

import type { EventType } from "@/db/event-types";
import { WEIGHED_AS_LABELS, isWeighedAs, type WeighedAs } from "../../db/weighed-as";
import { MAX_WEIGHT_GRAMS } from "./limits";

// Used in the browser and on the server. No server-only imports.

export type Weight = { weightGrams: number | null; weighedAs: WeighedAs | null };

/** Reads a typed weight in grams. The database would round more decimals without saying so. */
export function readWeight(
  text: string,
): { grams: number; error?: undefined } | { grams?: undefined; error: string } {
  const typed = text.trim();
  if (!typed) return { error: "Enter the weight in grams." };
  if (!/^(\d+\.?\d*|\.\d+)$/.test(typed)) {
    return { error: "The weight must be a number in grams, like 412 or 412.5." };
  }
  if (/\.\d{2,}$/.test(typed)) return { error: "The weight can have 1 decimal at most, like 412.5." };
  const grams = Number(typed);
  if (grams <= 0) return { error: "The weight must be more than 0." };
  if (grams > MAX_WEIGHT_GRAMS) {
    return { error: `The weight can't be more than ${MAX_WEIGHT_GRAMS.toLocaleString("en-US")} g.` };
  }
  return { grams };
}

/** Reads the weight and what was weighed from a form. */
export function readWeightFields(
  formData: FormData,
): { weightGrams: number; weighedAs: WeighedAs; error?: undefined } | { error: string } {
  const weight = readWeight(String(formData.get("weight") ?? ""));
  if (weight.error !== undefined) return { error: weight.error };
  const weighedAs = formData.get("weighedAs");
  if (!isWeighedAs(weighedAs)) return { error: "Pick what you weighed." };
  return { weightGrams: weight.grams, weighedAs };
}

/** E.g. "1,204.5 g". */
export function gramsText(grams: number): string {
  return `${grams.toLocaleString("en-US", { maximumFractionDigits: 1 })} g`;
}

/** E.g. "412 g wet, buds only", or undefined if there's no weight. */
export function wetWeightText({ weightGrams, weighedAs }: Weight): string | undefined {
  if (weightGrams === null) return undefined;
  const what = weighedAs ? `, ${WEIGHED_AS_LABELS[weighedAs].toLowerCase()}` : "";
  return `${gramsText(weightGrams)} wet${what}`;
}

const GROWING_AGAIN: EventType[] = ["to_veg", "flipped", "flowering"];

/**
 * The harvest a batch is still at: its last one, unless it went back to growing after it (a reveg).
 * `active` is every event that counts, oldest first, with the history from before a split.
 */
export function currentHarvest<T extends { type: EventType }>(active: T[]): T | undefined {
  const index = active.findLastIndex((e) => e.type === "harvested");
  if (index < 0 || active.slice(index + 1).some((e) => GROWING_AGAIN.includes(e.type))) {
    return undefined;
  }
  return active[index];
}

type HarvestEvent = Weight & { type: EventType; lossCount: number | null };

/**
 * The wet weight from a batch's last harvest, and how many plants it was for. `own` are only the
 * events logged on that batch itself, oldest first: the harvest was weighed for all its plants, so
 * batches split from it later don't have a weight of their own. Plants lost after the harvest were
 * on the scale too, so those count.
 */
export function wetWeight(startingPlantCount: number, own: HarvestEvent[]) {
  const index = own.findLastIndex((e) => e.type === "harvested");
  const harvest = own[index];
  if (!harvest || harvest.weightGrams === null) return undefined;
  const lost = own.slice(0, index).reduce((sum, e) => sum + (e.lossCount ?? 0), 0);
  return {
    weightGrams: harvest.weightGrams,
    weighedAs: harvest.weighedAs,
    plantCount: Math.max(0, startingPlantCount - lost),
  };
}

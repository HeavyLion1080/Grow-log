import { isPutAway } from "./batch-status";
import { MAX_WATER_AMOUNT, WATERED_AS, WATER_UNITS, type WateredAs, type WaterUnit } from "../../db/watering";
import { readNumber } from "../rooms/readings";
import { readWater } from "../reservoirs/reservoirs";
import type { Stage } from "./batch-status";
import { dayIn } from "./event-time";

// Watering and feeding by hand (T117). Plain functions, safe for client components.

/** What one watering was, for every batch it covered. */
export type WateringValues = {
  amount: number | null;
  unit: WaterUnit | null;
  measuredAs: WateredAs | null;
  /** What went in. */
  ec: number | null;
  ph: number | null;
  runoffEc: number | null;
  runoffPh: number | null;
  /** How much of what went in ran off (T284). */
  runoffPercent: number | null;
};
/** As it shows on a batch: `batches` is how many it still counts on, since a total is for all of them. */
export type WateringInfo = WateringValues & { id: string; recipeId: string | null; recipe?: string; batches: number };

/** Hand watering is for plants that are growing, so not once they're cut. */
export const canWater = (b: { stage?: Stage; plantCount: number }) =>
  b.plantCount > 0 && b.stage !== "Drying" && !isPutAway(b.stage) && b.stage !== "Archived";

/** `isOwn` is false for one from before the batch was split off. */
type Watered = { lastWatered?: { occurredAt: Date; isOwn: boolean; watering?: WateringInfo } };
/** What "Same as last time" fills in (T285), and when that was. */
export type SameAgain = Pick<WateringInfo, "amount" | "unit" | "measuredAs" | "recipeId"> & { text: string; occurredAt: Date };

const isUsable = (w?: WateringInfo) => w !== undefined && (w.amount !== null || w.recipeId !== null);

/**
 * The last watering that wasn't like the latest one, for growers who switch between feed and plain water
 * (T297). By the recipe's name, so an edited recipe with the same name isn't another one.
 */
export function earlierWatering<E extends { type: string; watering?: WateringInfo }>(history: E[]): E | undefined {
  const watered = history.filter((e) => e.type === "watered");
  const latest = watered.at(-1)?.watering;
  return watered.findLast(
    ({ watering: w }) => isUsable(w) && !(latest && (["amount", "unit", "measuredAs", "recipe"] as const).every((k) => w![k] === latest[k])),
  );
}

/**
 * The last watering of these batches, if they all had the same, or the same for each plant. A total is
 * only right for exactly the batches it was for, before any of them was split. What was measured, like EC, isn't part of it: that's new each time.
 */
export function sameAgain(batches: Watered[]): SameAgain | undefined {
  const last = batches[0]?.lastWatered;
  const w = last?.watering;
  if (!w || !isUsable(w)) return undefined;
  const isSame = ({ lastWatered: other }: Watered) =>
    w.measuredAs === "total"
      ? other?.isOwn && other.watering?.id === w.id
      : other?.watering && (["amount", "unit", "measuredAs", "recipeId"] as const).every((k) => other.watering![k] === w[k]);
  if (!batches.every(isSame) || (w.measuredAs === "total" && batches.length !== w.batches)) return undefined;
  const { amount, unit, measuredAs, recipeId } = w;
  const text = [amountOver(w, w.batches), w.recipe && `with ${w.recipe}`].filter(Boolean).join(" ");
  return { amount, unit, measuredAs, recipeId, text, occurredAt: new Date(Math.max(...batches.map((b) => +b.lastWatered!.occurredAt))) };
}

/**
 * True if a batch can be watered on the picked day (YYYY-MM-DD): it's growing, or it's drying now and
 * the day is before its harvest, for a watering that was forgotten. Not the harvest's own day, since a
 * past day's event goes after that day's others.
 */
export const couldWater = (b: { stage?: Stage; plantCount: number; stageStartedAt?: Date }, day: string, timeZone: string) =>
  canWater(b) || (day !== "" && b.stage === "Drying" && b.plantCount > 0 && b.stageStartedAt !== undefined && day < dayIn(timeZone, b.stageStartedAt));

/** The amount box, for the save and for the mix shown while typing. */
export const readAmount = (typed: string) => readNumber(typed, "How much", 0.01, MAX_WATER_AMOUNT, "", 2);

/** The amount with its unit, and whether it's per plant. All three or none. */
export function readAmountFields(
  get: (name: string) => string,
): (Pick<WateringValues, "amount" | "unit" | "measuredAs"> & { error?: undefined }) | { error: string } {
  const amount = readAmount(get("amount"));
  if (amount.error !== undefined) return { error: amount.error };
  if (amount.value === null) return { amount: null, unit: null, measuredAs: null };
  const unit = WATER_UNITS.find((u) => u === get("unit"));
  const measuredAs = WATERED_AS.find((m) => m === get("measuredAs"));
  if (!unit) return { error: "Pick gal, L or ml." };
  if (!measuredAs) return { error: "Pick whether that's for each plant or all together." };
  return { amount: amount.value, unit, measuredAs };
}

/** What the form sends. Everything can be left empty: "watered" alone is worth knowing. */
export function readWatering(get: (name: string) => string): (WateringValues & { error?: undefined }) | { error: string } {
  const amount = readAmountFields(get);
  if (amount.error !== undefined) return { error: amount.error };
  const pair = (ec: string, ph: string) => (ec.trim() || ph.trim() ? readWater(ec, ph, "") : { ec: null, ph: null, error: undefined });
  const went = pair(get("ec"), get("ph"));
  if (went.error !== undefined) return { error: went.error };
  const runoff = pair(get("runoffEc"), get("runoffPh"));
  if (runoff.error !== undefined) return { error: `Runoff: ${runoff.error}` };
  const percent = readNumber(get("runoffPercent"), "How much ran off", 0, 100, "%", 0);
  if (percent.error !== undefined) return { error: percent.error };
  return {
    ...amount,
    ec: went.ec,
    ph: went.ph,
    runoffEc: runoff.ec,
    runoffPh: runoff.ph,
    runoffPercent: percent.value,
  };
}

const GALLONS: Record<WaterUnit, number> = { gal: 1, L: 1 / 3.785411784, ml: 1 / 3785.411784 };

/** How many gallons to mix for a watering, for a recipe that's per gallon. */
export function gallonsToMix({ amount, unit, measuredAs }: { amount: number; unit: WaterUnit; measuredAs: WateredAs }, plants: number): number {
  return amount * GALLONS[unit] * (measuredAs === "per_plant" ? plants : 1);
}

/** "EC 2.4 · pH 5.8" of what went in or ran off. */
const pairText = (ec: number | null, ph: number | null) => [ec !== null && `EC ${ec}`, ph !== null && `pH ${ph}`].filter(Boolean).join(", ");

/** "0.5 gal a plant", or "20 gal over 6 batches" for a total. */
export function amountOver(w: Pick<WateringValues, "amount" | "unit" | "measuredAs">, batches: number): string | undefined {
  if (w.amount === null) return undefined;
  return `${w.amount.toLocaleString("en-US")} ${w.unit} ${w.measuredAs === "per_plant" ? "a plant" : batches > 1 ? `over ${batches} batches` : "in total"}`;
}

/**
 * "Watered 1 gal a plant with Bloom · EC 2.4, pH 5.8 · runoff EC 2.8, pH 6.1". A total always says how
 * many batches it was for, so it never reads as what one of them got.
 */
export function wateringTitle(w: Omit<WateringInfo, "id" | "recipeId"> | undefined): string {
  if (!w) return "Watered";
  const amount = amountOver(w, w.batches);
  const runoff = [w.runoffPercent !== null && `${w.runoffPercent}%`, pairText(w.runoffEc, w.runoffPh)].filter(Boolean).join(", ");
  return [
    ["Watered", amount, w.recipe && `with ${w.recipe}`].filter(Boolean).join(" "),
    pairText(w.ec, w.ph),
    runoff && `runoff ${runoff}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

import { MAX_WATER_AMOUNT, WATERED_AS, WATER_UNITS, type WateredAs, type WaterUnit } from "../../db/watering";
import { readNumber } from "../rooms/readings";
import { readWater } from "../reservoirs/reservoirs";
import type { Stage } from "./batch-status";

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
};
/** As it shows on a batch: `batches` is how many it still counts on, since a total is for all of them. */
export type WateringInfo = WateringValues & { recipe?: string; batches: number };

/** Hand watering is for plants that are growing, so not once they're cut. */
export const canWater = (b: { stage?: Stage; plantCount: number }) =>
  b.plantCount > 0 && b.stage !== "Drying" && b.stage !== "Dried" && b.stage !== "Archived";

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
  return {
    ...amount,
    ec: went.ec,
    ph: went.ph,
    runoffEc: runoff.ec,
    runoffPh: runoff.ph,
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
export function wateringTitle(w: WateringInfo | undefined): string {
  if (!w) return "Watered";
  const amount = amountOver(w, w.batches);
  const runoff = pairText(w.runoffEc, w.runoffPh);
  return [
    ["Watered", amount, w.recipe && `with ${w.recipe}`].filter(Boolean).join(" "),
    pairText(w.ec, w.ph),
    runoff && `runoff ${runoff}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

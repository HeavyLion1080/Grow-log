import { addDays } from "../today/due-tasks";
import type { Clock } from "./day-counter";
import { formatCalendarDay } from "./format-day";
import { expectedHarvest, type HarvestBatch } from "./harvest-time";

// Which used zones free up soon (T177), worked out in the browser and never stored.

/** A harvest further off than this isn't soon. About how far ahead cuts are taken for a zone. */
const SOON_DAYS = 28;

/**
 * How many used zones free up once what's drying is dry, and how many after harvests in the next 4
 * weeks, with the day the last of those should be done. A zone counts only if everything in it goes.
 * `unknown` are zones in flower with no expected harvest, so the grower knows what isn't counted.
 * `zones` has each used zone's batches (`TableGroup.used`).
 */
export function freesSoon(
  zones: HarvestBatch[][],
  { today, timeZone }: Clock,
): { drying: number; harvests: number; by?: string; isEstimated: boolean; unknown: number } {
  const soon = { drying: 0, harvests: 0, by: undefined as string | undefined, isEstimated: false, unknown: 0 };
  const limit = addDays(today, SOON_DAYS);
  for (const batches of zones) {
    const growing = batches.filter((b) => b.stage !== "Drying");
    const harvests = growing.flatMap((b) => expectedHarvest(b, timeZone) ?? []);
    const isAllInFlower = growing.every((b) => b.stage === "Flower");
    if (isAllInFlower && harvests.length < growing.length) soon.unknown++;
    if (harvests.length < growing.length || harvests.some((h) => h.to > limit)) continue;
    if (growing.length === 0) {
      soon.drying++;
      continue;
    }
    soon.harvests++;
    const last = harvests.map((h) => h.to).sort().at(-1)!;
    if (!soon.by || last > soon.by) soon.by = last;
    soon.isEstimated ||= harvests.some((h) => h.isEstimated);
  }
  return soon;
}

/**
 * What follows the free zones: "2 more after harvests by Jan 10, 2027" and "1 more once dry and
 * moved", each empty if there are none. After "full" it's "2 free", not "2 more".
 */
export function soonText({ drying, harvests, by }: ReturnType<typeof freesSoon>, today: string, isFull = false) {
  const more = isFull ? "free" : "more";
  return {
    harvests:
      harvests > 0
        ? `${harvests} ${more} after ${harvests === 1 ? "a harvest" : "harvests"} ${by! < today ? "due now" : `by ${formatCalendarDay(by!)}`}`
        : "",
    drying: drying > 0 ? `${drying} ${more} once dry and moved` : "",
  };
}

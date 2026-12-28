// How long a strain or pheno takes until it's ready (T47). Shared by the forms (browser) and the
// server actions. No server-only imports.

/**
 * The day it's ready, as a range of day numbers like on screen: 53 is flower day 53, or day 53 since
 * sown for an autoflower (`isFromSeed`). One day is the same number twice.
 */
export type FlowerTime = { min: number; max: number; isFromSeed: boolean };

/** How it's saved, on a strain and on a pheno: all three, or none if it isn't known. */
export type TimeColumns = {
  flowerDaysMin: number | null;
  flowerDaysMax: number | null;
  /** Saved with it, so a time never counts from something else after the strain changed kind. */
  flowerDaysFromSeed: boolean | null;
};

export const NO_TIME: TimeColumns = { flowerDaysMin: null, flowerDaysMax: null, flowerDaysFromSeed: null };

/** Also checked by the database. */
export const MIN_FLOWER_DAYS = 20;
export const MAX_FLOWER_DAYS = 300;

/** A saved time, or undefined if there's none or it's for the other kind of strain. */
export function timeOf(saved: TimeColumns, isAutoflower: boolean): FlowerTime | undefined {
  const { flowerDaysMin: min, flowerDaysMax: max, flowerDaysFromSeed: isFromSeed } = saved;
  if (min === null || max === null || isFromSeed !== isAutoflower) return undefined;
  return { min, max, isFromSeed };
}

const PATTERN = /^(\d{1,3}(?:[.,]5)?)(?:\s*(?:-|–|to)\s*(\d{1,3}(?:[.,]5)?))?\s*(d|days?|w|wks?|weeks?)?$/i;
const EXAMPLE = "Type days or weeks, e.g. 53, 8 weeks, or 8 to 9 weeks.";

/**
 * Reads a time typed as days or weeks, one or a range. Without a unit, a number under 20 is weeks:
 * nothing is ready in 20 days, or takes 20 weeks from the flip. Empty is no time.
 */
export function readFlowerTime(
  typed: string,
  isAutoflower: boolean,
): { time: FlowerTime | null; error?: undefined } | { error: string } {
  const text = typed.trim();
  if (!text) return { time: null };
  const match = PATTERN.exec(text);
  if (!match) return { error: EXAMPLE };
  const [first, last] = [match[1], match[2] ?? match[1]].map((n) => Number(n.replace(",", ".")));
  const unit = match[3]?.toLowerCase().at(0);
  if (!unit && first < 20 !== last < 20) return { error: `Add days or weeks to "${text}".` };
  const isWeeks = unit ? unit === "w" : first < 20;
  if (!isWeeks && !(Number.isInteger(first) && Number.isInteger(last))) {
    return { error: "Days have to be whole numbers." };
  }
  const [min, max] = [first, last].map((n) => (isWeeks ? Math.ceil(n * 7) : n));
  if (min > max) return { error: "The first number has to be the lower one." };
  if (min < MIN_FLOWER_DAYS || max > MAX_FLOWER_DAYS) {
    return { error: `It has to be from ${MIN_FLOWER_DAYS} to ${MAX_FLOWER_DAYS} days.` };
  }
  return { time: { min, max, isFromSeed: isAutoflower } };
}

export function toColumns(time: FlowerTime | null): TimeColumns {
  return time ? { flowerDaysMin: time.min, flowerDaysMax: time.max, flowerDaysFromSeed: time.isFromSeed } : NO_TIME;
}

const range = (from: number, to: number) => (from === to ? `${from}` : `${from} to ${to}`);

/** A saved time as it would be typed, e.g. "8 to 9 weeks" or "53 days". */
export function typedTime({ min, max }: FlowerTime): string {
  return min % 7 === 0 && max % 7 === 0 ? `${range(min / 7, max / 7)} weeks` : `${range(min, max)} days`;
}

/** "flower day 56 to 63 (8 to 9 weeks)", or "day 70 to 80 since sown". */
export function timeText(time: FlowerTime): string {
  const days = range(time.min, time.max);
  const typed = typedTime(time);
  return `${time.isFromSeed ? `day ${days} since sown` : `flower day ${days}`}${typed.endsWith("weeks") ? ` (${typed})` : ""}`;
}

import type { EventType } from "@/db/event-types";
import { changesStage, isStart } from "./batch-status";
import { daysBetween, isUnknownStart, stagePeriods, type NotedEvent } from "./day-counter";
import { dayIn } from "./event-time";
import { MAX_HEIGHT_CM } from "./limits";

// Heights, stretch, first pistils and sprouting (T25, T25b, T50). Shared by the pages (browser) and
// the server actions. Everything is worked out from a batch's events, oldest first, without voided
// ones, and with its history from before a split.

// ---- Heights ----

const CM_PER_INCH = 2.54;

/**
 * Reads a height typed in inches, as cm: saved in cm and shown in inches, like temps in °C. A comma
 * works as the decimal point too. 2 decimals in both, so inches come back as they were typed.
 */
export function parseHeight(raw: string): { cm: number; error?: undefined } | { error: string } {
  const text = raw.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    return { error: "Type the height in inches, as a number with at most 2 decimals, e.g. 30.5." };
  }
  const cm = Math.round(Number(text) * CM_PER_INCH * 100) / 100;
  if (cm <= 0) return { error: "The height has to be more than 0 in." };
  if (cm > MAX_HEIGHT_CM) return { error: `The height can't be more than ${toInches(MAX_HEIGHT_CM)} in.` };
  return { cm };
}

/** A saved height in inches, e.g. 30.5, with at most 2 decimals. */
export function toInches(cm: number): number {
  return Math.round((cm / CM_PER_INCH) * 100) / 100;
}

export function formatHeight(cm: number): string {
  return `${toInches(cm)} in`;
}

type HeightEvent = { type: EventType; occurredAt: Date; heightCm: number | null };

/**
 * The batch's latest height on this day, if the new one is far from it: more than 10% and at least
 * 2 inches. Then one of them is probably wrong, or about another batch. Close ones are just two
 * measurements.
 */
export function heightClash<T extends HeightEvent>(
  logged: T[],
  cm: number,
  day: string,
  timeZone: string,
): T | undefined {
  const same = logged.findLast(
    (e) => e.type === "height" && e.heightCm !== null && dayIn(timeZone, e.occurredAt) === day,
  );
  if (!same || same.heightCm === null) return undefined;
  const apart = Math.abs(cm - same.heightCm);
  return apart >= 2 * CM_PER_INCH && apart > Math.min(cm, same.heightCm) * 0.1 ? same : undefined;
}

// ---- Stretch ----

/** How far from the start of flower a height still counts as the one at the flip. */
export const FLIP_HEIGHT_DAYS = 3;

export type Measured = { cm: number; occurredAt: Date; isEstimated: boolean; flowerDay: number };

export type Stretch = {
  /** The height closest to the day flower started. Undefined if none is close enough. */
  from?: Measured;
  /** The tallest one after it, on a later day. */
  to?: Measured;
  ratio?: number;
  isEstimated: boolean;
  /** Still in flower, so it may stretch more. */
  isSoFar: boolean;
};

/**
 * How much the batch stretched in its latest flower period: its tallest height after the flip over
 * the one at the flip (for autoflowers, when they started flowering). Nobody has to say when the
 * stretch ended, since plants don't grow much taller after it. Undefined if it never flowered.
 */
export function stretch(events: (NotedEvent & HeightEvent)[], timeZone: string): Stretch | undefined {
  const flower = stagePeriods(events).findLast((p) => p.stage === "Flower");
  if (!flower) return undefined;
  const flowerStart = dayIn(timeZone, flower.startedAt);
  const lastDay = flower.endedAt && dayIn(timeZone, flower.endedAt);
  const heights = events.flatMap((e) => {
    if (e.type !== "height" || e.heightCm === null) return [];
    const day = dayIn(timeZone, e.occurredAt);
    if (lastDay && day > lastDay) return [];
    const { heightCm: cm, occurredAt, isEstimated = false } = e;
    return [{ cm, occurredAt, isEstimated, day, apart: daysBetween(flowerStart, day) }];
  });
  type Height = (typeof heights)[number];
  const measured = (h: Height | undefined): Measured | undefined =>
    h && {
      cm: h.cm,
      occurredAt: h.occurredAt,
      isEstimated: h.isEstimated,
      // Day 1 is the flip, so a height from before it has a flower day of 0 or less.
      flowerDay: h.apart + 1,
    };

  // The closest day wins, then the one before the flip, then the latest that day.
  const from = heights
    .filter((h) => Math.abs(h.apart) <= FLIP_HEIGHT_DAYS)
    .toReversed()
    .toSorted((a, b) => Math.abs(a.apart) - Math.abs(b.apart) || a.apart - b.apart)
    .at(0);
  const later = from ? heights.filter((h) => h.day > from.day) : [];
  // The first of the tallest, since that's when it stopped.
  const to = later.reduce<Height | undefined>((top, h) => (top && top.cm >= h.cm ? top : h), undefined);
  return {
    from: measured(from),
    to: measured(to),
    ratio: from && to && to.cm / from.cm,
    isEstimated: Boolean(flower.isEstimated || from?.isEstimated || to?.isEstimated),
    isSoFar: !flower.end && !events.some((e) => e.type === "split"),
  };
}

// ---- First pistils ----

/**
 * The flower period a day falls in, if a flip started it. By day, not by time: a flip whose date was
 * fixed can be saved after the pistils of the same day.
 */
function flippedPeriod(events: NotedEvent[], day: string, timeZone: string) {
  const period = stagePeriods(events).findLast((p) => dayIn(timeZone, p.startedAt) <= day && p.stage === "Flower");
  if (!period || period.start.type !== "flipped") return undefined;
  return period.endedAt && dayIn(timeZone, period.endedAt) < day ? undefined : period;
}

export type PistilDays = {
  occurredAt: Date;
  /** The flip it counts from. Undefined if there's none on or before that day, e.g. after a date fix. */
  flippedAt?: Date;
  /** A length of time, so the day of the flip isn't counted. */
  days?: number;
  isEstimated: boolean;
};

/** Days from flip to first pistils, once per flip: a revegged batch can have it twice. */
export function pistilDays(events: NotedEvent[], timeZone: string): PistilDays[] {
  return events
    .filter((e) => e.type === "first_pistils")
    .map(({ occurredAt, isEstimated = false }) => {
      const day = dayIn(timeZone, occurredAt);
      const flip = flippedPeriod(events, day, timeZone);
      if (!flip) return { occurredAt, isEstimated };
      return {
        occurredAt,
        flippedAt: flip.startedAt,
        days: daysBetween(dayIn(timeZone, flip.startedAt), day),
        isEstimated: isEstimated || flip.isEstimated,
      };
    });
}

/**
 * Why first pistils can't be logged on this day, or undefined if they can. `events` are the batch's
 * others. They count from the flip, so there has to be one, and each flip has them once.
 */
export function pistilsBlocker(events: NotedEvent[], day: string, timeZone: string): string | undefined {
  const flip = flippedPeriod(events, day, timeZone);
  if (!flip) return "First pistils count from the flip, and this batch wasn't in flower from a flip on that day.";
  const isLogged = events.some(
    (e) =>
      e.type === "first_pistils" &&
      flippedPeriod(events, dayIn(timeZone, e.occurredAt), timeZone)?.start === flip.start,
  );
  return isLogged
    ? "This batch already has its first pistils for this flip. Fix the date of that one instead."
    : undefined;
}

// ---- Sprouting ----

export type Sprouting = {
  /** A length of time, so the day it was sown isn't counted. Undefined if that day is unknown. */
  days?: number;
  isEstimated: boolean;
};

/** Days from sown to sprouted. Undefined if it wasn't logged. */
export function daysToSprout(events: NotedEvent[], timeZone: string): Sprouting | undefined {
  const sown = events.find((e) => e.type === "sown");
  const sprouted = events.find((e) => e.type === "sprouted");
  if (!sown || !sprouted) return undefined;
  const isEstimated = Boolean(sown.isEstimated || sprouted.isEstimated);
  if (isUnknownStart(sown)) return { isEstimated };
  return {
    days: daysBetween(dayIn(timeZone, sown.occurredAt), dayIn(timeZone, sprouted.occurredAt)),
    isEstimated,
  };
}

/** Asked before saving a sprout date after the batch left the seedling stage. */
export function sproutWarning(before: { type: EventType }[]): string | undefined {
  return before.some((e) => changesStage(e.type) && !isStart(e.type))
    ? "This batch was already past seedling by that date."
    : undefined;
}

export type PopSprouts = {
  total: number;
  up: number;
  /** Lost, and nothing says it ever came up. */
  lost: number;
  /** Neither, so nobody said yet. */
  unlogged: number;
};

/**
 * How many seeds of a pop came up: the ones with a sprout date, or that got to a later stage.
 * Undefined until one sprout date is logged, so a pop from before T50 doesn't look like it failed.
 */
export function popSprouts(
  pop: { events: { type: EventType }[]; plantCount: number }[],
): PopSprouts | undefined {
  if (!pop.some((b) => b.events.some((e) => e.type === "sprouted"))) return undefined;
  const isUp = ({ type }: { type: EventType }) =>
    type === "sprouted" || (changesStage(type) && !isStart(type) && type !== "archived");
  const rest = pop.filter((b) => !b.events.some(isUp));
  const lost = rest.filter((b) => b.plantCount === 0).length;
  return { total: pop.length, up: pop.length - rest.length, lost, unlogged: rest.length - lost };
}

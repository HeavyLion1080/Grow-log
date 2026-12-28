import {
  MAX_HUMIDITY,
  MAX_TEMP_C,
  MIN_TEMP_C,
  type ReadingKind,
} from "../../db/readings";
import { daysBetween } from "../batches/day-counter";
import { dayIn } from "../batches/event-time";

// Plain functions, safe for client components. Temps are stored in °C and shown in °F (T28b).

/** °F to °C, to 2 decimals, so 1 decimal in °F comes back the same. */
export function fToC(f: number): number {
  return Math.round((((f - 32) * 5) / 9) * 100) / 100;
}

/** °C to °F, to 1 decimal. */
export function cToF(c: number): number {
  // `|| 0` turns -0 into 0, so it never shows as "-0°F".
  return Math.round(((c * 9) / 5 + 32) * 10) / 10 || 0;
}

export const MIN_TEMP_F = cToF(MIN_TEMP_C);
export const MAX_TEMP_F = cToF(MAX_TEMP_C);

/** What a room's air is described by. VPD and dew point are worked out, never stored. */
export type Measure = "temp" | "humidity" | "vpd" | "dewPoint";

/** A number with its unit, as shown: "64.2°F", "58%" or "1.2 kPa". */
export function measureText(measure: Measure, value: number): string {
  if (measure === "humidity") return `${value}%`;
  return measure === "vpd" ? `${value} kPa` : `${value}°F`;
}

/**
 * The dew point in °C, worked out from temp and humidity with the Magnus formula, never stored
 * (T87). Undefined without both, or at 0% humidity, which has none.
 */
export function dewPointC(tempC: number | null, humidity: number | null): number | undefined {
  if (tempC === null || humidity === null || humidity <= 0) return undefined;
  const [a, b] = [17.625, 243.04];
  const x = Math.log(humidity / 100) + (a * tempC) / (b + tempC);
  return (b * x) / (a - x);
}

/**
 * The VPD in kPa, to 2 decimals (T21): how much more water the air could hold, by the same Magnus
 * formula as the dew point. From the room's air, so it reads higher than one from leaf temperature.
 */
export function vpdKpa(tempC: number | null, humidity: number | null): number | undefined {
  if (tempC === null || humidity === null) return undefined;
  const saturated = 0.61094 * Math.exp((17.625 * tempC) / (243.04 + tempC));
  return Math.round(saturated * (1 - humidity / 100) * 100) / 100;
}

type Parsed =
  | { value: number | null; error?: undefined }
  | { value?: undefined; error: string };

/** A typed number with at most 1 decimal (or 2), or null if the box was left empty. */
export function readNumber(
  text: string,
  name: string,
  min: number,
  max: number,
  unit: string,
  decimals: 0 | 1 | 2 = 1,
): Parsed {
  // Some iPhone keypads have a comma for the decimal key.
  const trimmed = text.trim().replace(",", ".");
  if (!trimmed) return { value: null };
  if (decimals === 0 && !/^-?\d+$/.test(trimmed)) return { error: `${name}: type a whole number.` };
  if (!(decimals === 1 ? /^-?\d+(\.\d)?$/ : /^-?\d+(\.\d{1,2})?$/).test(trimmed))
    return { error: `${name}: type a number with at most ${decimals === 1 ? "1 decimal" : "2 decimals"}.` };
  const value = Number(trimmed);
  if (value < min || value > max)
    return { error: `${name} must be from ${min} to ${max}${unit}.` };
  return { value };
}

export type Values = { tempC: number | null; humidity: number | null };

/** A temp in °F and a humidity in %, as typed. At least one is needed. */
export function readValues(
  tempF: string,
  humidity: string,
  what = "",
): (Values & { error?: undefined }) | { error: string } {
  const prefix = what ? `${what} ` : "";
  const temp = readNumber(tempF, `${prefix}temp`, MIN_TEMP_F, MAX_TEMP_F, "°F");
  if (temp.error !== undefined) return { error: firstUpper(temp.error) };
  const rh = readNumber(humidity, `${prefix}humidity`, 0, MAX_HUMIDITY, "%");
  if (rh.error !== undefined) return { error: firstUpper(rh.error) };
  if (temp.value === null && rh.value === null) {
    return { error: firstUpper(`${prefix}temp or humidity is needed.`) };
  }
  return {
    tempC: temp.value === null ? null : fToC(temp.value),
    humidity: rh.value,
  };
}

const firstUpper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A day's low and high: each needs a value, and a low can't be above its high. */
export function readDayRange(
  low: { tempF: string; humidity: string },
  high: { tempF: string; humidity: string },
): { low: Values; high: Values; error?: undefined } | { error: string } {
  const lowValues = readValues(low.tempF, low.humidity, "low");
  if (lowValues.error !== undefined) return { error: lowValues.error };
  const highValues = readValues(high.tempF, high.humidity, "high");
  if (highValues.error !== undefined) return { error: highValues.error };
  for (const key of ["tempC", "humidity"] as const) {
    const [l, h] = [lowValues[key], highValues[key]];
    const name = key === "tempC" ? "temp" : "humidity";
    if ((l === null) !== (h === null))
      return { error: `Type both the low and the high ${name}, or neither.` };
    if (l !== null && h !== null && l > h)
      return { error: `The low ${name} can't be above the high.` };
  }
  return { low: lowValues, high: highValues };
}

/** How far ahead of the server's clock a reading's time may be, for a device clock that runs fast. */
export const CLOCK_SLACK_MS = 5 * 60_000;

/** A spot reading's time, sent by the device as an ISO string. Can't be in the future. */
export function readTakenAt(
  text: string,
  now = new Date(),
): { takenAt: Date; error?: undefined } | { error: string } {
  const takenAt = new Date(text);
  if (!text || Number.isNaN(takenAt.getTime()))
    return { error: "Pick a valid date and time." };
  // Catches a typo in the year, like 0202.
  if (takenAt.getUTCFullYear() < 2000) return { error: "Check the year." };
  if (takenAt.getTime() > now.getTime() + CLOCK_SLACK_MS) {
    return { error: "The time can't be in the future." };
  }
  return { takenAt };
}

/** A day's low and high are saved at noon UTC, the same calendar day in every US time zone. */
export function dayRangeTime(day: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  const date = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day)
    return undefined;
  if (date.getUTCFullYear() < 2000) return undefined;
  return date;
}

export type RoomReading = {
  id: string;
  roomId: string;
  takenAt: Date;
  kind: ReadingKind;
  tempC: number | null;
  humidity: number | null;
};

/** The calendar day a reading belongs to. A day's low and high belong to the day they were typed for. */
export function readingDay(
  reading: Pick<RoomReading, "kind" | "takenAt">,
  timeZone: string,
): string {
  return reading.kind === "spot"
    ? dayIn(timeZone, reading.takenAt)
    : reading.takenAt.toISOString().slice(0, 10);
}

/**
 * How old a reading looks (T175): "(3 days ago)" from 2 days back, so the line can be dimmed, and
 * nothing for today or yesterday. Both days are calendar days (YYYY-MM-DD) on the device.
 */
export function readingAgeText(day: string, today: string): string | undefined {
  const days = daysBetween(day, today);
  return days >= 2 ? `(${days} days ago)` : undefined;
}

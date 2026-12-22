import {
  MAX_HUMIDITY,
  MAX_TEMP_C,
  MIN_TEMP_C,
  type ReadingKind,
} from "../../db/readings";
import {
  daysBetween,
  stagePeriods,
  type DayEvent,
} from "../batches/day-counter";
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

const tempText = (c: number) => `${cToF(c)}°F`;
const humidityText = (h: number) => `${h}%`;

/** "64.2°F · 58%", or just the one that was read. */
export function valuesText({
  tempC,
  humidity,
}: Pick<RoomReading, "tempC" | "humidity">): string {
  return [
    tempC === null ? "" : tempText(tempC),
    humidity === null ? "" : humidityText(humidity),
  ]
    .filter(Boolean)
    .join(" · ");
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
 * A spot reading, e.g. "64.2°F · 58% · dew point 49.1°F". Not for a day's low and high: its lowest
 * temp and lowest humidity rarely come at the same moment, so a dew point from them would be wrong.
 */
export function spotText(reading: Pick<RoomReading, "tempC" | "humidity">): string {
  const dewPoint = dewPointC(reading.tempC, reading.humidity);
  const values = valuesText(reading);
  return dewPoint === undefined ? values : `${values} · dew point ${tempText(dewPoint)}`;
}

/** "64.2–68°F", or one value if low and high are the same. Empty if there's none. */
export function rangeText(
  range: Range | undefined,
  unit: "temp" | "humidity",
): string {
  if (!range) return "";
  const show = unit === "temp" ? (c: number) => String(cToF(c)) : String;
  const [low, high] = [show(range.low), show(range.high)];
  const sign = unit === "temp" ? "°F" : "%";
  return low === high ? `${low}${sign}` : `${low}–${high}${sign}`;
}

type Parsed =
  | { value: number | null; error?: undefined }
  | { value?: undefined; error: string };

/** A typed number with at most 1 decimal, or null if the box was left empty. */
function readNumber(
  text: string,
  name: string,
  min: number,
  max: number,
  unit: string,
): Parsed {
  // Some iPhone keypads have a comma for the decimal key.
  const trimmed = text.trim().replace(",", ".");
  if (!trimmed) return { value: null };
  if (!/^-?\d+(\.\d)?$/.test(trimmed))
    return { error: `${name}: type a number with at most 1 decimal.` };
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

export type Range = { low: number; high: number };

function rangeOf(values: (number | null)[]): Range | undefined {
  const known = values.filter((v): v is number => v !== null);
  if (known.length === 0) return undefined;
  return { low: Math.min(...known), high: Math.max(...known) };
}

/** The lowest and highest temp and humidity of some readings. */
export function rangesOf(list: Pick<RoomReading, "tempC" | "humidity">[]) {
  return {
    temp: rangeOf(list.map((r) => r.tempC)),
    humidity: rangeOf(list.map((r) => r.humidity)),
  };
}

/**
 * The lowest and highest dew point of some readings, in °C (T151). Spot readings with both temp
 * and humidity only: a day's low and high never count, since its lowest temp and lowest humidity
 * rarely come at the same moment.
 */
export function dewPointRange(
  list: Pick<RoomReading, "kind" | "tempC" | "humidity">[],
): Range | undefined {
  return rangeOf(
    list
      .filter((r) => r.kind === "spot")
      .map((r) => dewPointC(r.tempC, r.humidity) ?? null),
  );
}

/** "60–64°F, 55–62%, dew point 45–47.1°F", or whichever was read. Dew point from spot readings only. */
export function conditionsText(
  list: Pick<RoomReading, "kind" | "tempC" | "humidity">[],
): string {
  const { temp, humidity } = rangesOf(list);
  const dewPoint = dewPointRange(list);
  return [
    rangeText(temp, "temp"),
    rangeText(humidity, "humidity"),
    dewPoint ? `dew point ${rangeText(dewPoint, "temp")}` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

/** The day after a calendar day (YYYY-MM-DD). */
function nextDay(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/**
 * The batch's latest dry: from its harvest to the next stage (dry done, an archive, a reveg) or a
 * split, since a split original's days stop on the day of the split. No end while still drying.
 */
function latestDry(history: HistoryEvent[]) {
  const dry = stagePeriods(history).findLast((p) => p.stage === "Drying");
  if (!dry) return undefined;
  const split = history.find(
    (e) =>
      e.type === "split" &&
      e.occurredAt >= dry.startedAt &&
      (!dry.endedAt || e.occurredAt < dry.endedAt),
  );
  const end = split ?? dry.end;
  return {
    start: dry.start,
    startedAt: dry.startedAt,
    end,
    endedAt: end?.occurredAt,
  };
}

export type ZoneRoom = { zoneId: string; roomId: string; roomName: string };
export type HistoryEvent = DayEvent & { zoneId: string | null };

export type RoomDay = {
  roomId: string;
  roomName: string;
  /** The move that put the batch in this room is a guess. */
  isEstimated: boolean;
  readings: RoomReading[];
};

export type DryConditions = {
  startDay: string;
  /** Dry done, a stage after drying, a split, or today while it's still drying. */
  endDay: string;
  isDrying: boolean;
  /**
   * How long the dry was, like on the batch's day counts: the day it ended belongs to the next
   * stage. While drying, today's dry day number (harvest day is day 1).
   */
  length: number;
  /** The harvest or the event that ended the dry is a guess, so the days are too. */
  isEstimated: boolean;
  /** Each calendar day from the harvest to the end, both included, oldest first, with the room or rooms the batch was in that day. */
  days: { day: string; rooms: RoomDay[] }[];
  /** Every room it was in during the dry, in the order it got there. */
  rooms: { roomId: string; roomName: string }[];
  temp?: Range;
  humidity?: Range;
  /** From spot readings only, never from a day's low and high (dewPointRange). */
  dewPoint?: Range;
  daysWithReadings: number;
};

/**
 * The conditions of a batch's latest dry, from its harvest to the event after it (dry done, an
 * archive, a reveg) or today. Each day, the batch was in the room of its last move before that day
 * and the room of every move on it, so on a move day both rooms count. `history` is the batch's
 * events that count, with the history from before a split, oldest first, as on its page.
 * Undefined if it was never harvested.
 */
export function dryConditions(
  history: HistoryEvent[],
  zoneRooms: ZoneRoom[],
  readings: RoomReading[],
  clock: { today: string; timeZone: string },
): DryConditions | undefined {
  const dry = latestDry(history);
  if (!dry) return undefined;
  const { timeZone } = clock;
  const startDay = dayIn(timeZone, dry.startedAt);
  const endDay = dry.endedAt ? dayIn(timeZone, dry.endedAt) : clock.today;

  const roomOfZone = new Map(zoneRooms.map((z) => [z.zoneId, z]));
  const moves = history
    .filter((e) => e.type === "moved" && e.zoneId)
    .map((e) => ({
      day: dayIn(timeZone, e.occurredAt),
      room: roomOfZone.get(e.zoneId!),
      isEstimated: Boolean(e.isEstimated),
    }))
    .filter((m) => m.room !== undefined);

  const readingsByRoomDay = new Map<string, RoomReading[]>();
  for (const r of readings) {
    const key = `${r.roomId} ${readingDay(r, timeZone)}`;
    readingsByRoomDay.set(key, [...(readingsByRoomDay.get(key) ?? []), r]);
  }

  const days: DryConditions["days"] = [];
  const rooms: DryConditions["rooms"] = [];
  // Days are YYYY-MM-DD, so they compare as text.
  for (let day = startDay; day <= endDay; day = nextDay(day)) {
    const before = moves.findLast((m) => m.day < day);
    const that = [
      ...(before ? [before] : []),
      ...moves.filter((m) => m.day === day),
    ];
    const roomDays: RoomDay[] = [];
    for (const move of that) {
      const { roomId, roomName } = move.room!;
      const found = roomDays.find((r) => r.roomId === roomId);
      if (found) {
        found.isEstimated ||= move.isEstimated;
        continue;
      }
      const list = (readingsByRoomDay.get(`${roomId} ${day}`) ?? []).toSorted(
        (a, b) => a.takenAt.getTime() - b.takenAt.getTime(),
      );
      roomDays.push({
        roomId,
        roomName,
        isEstimated: move.isEstimated,
        readings: list,
      });
      if (!rooms.some((r) => r.roomId === roomId))
        rooms.push({ roomId, roomName });
    }
    days.push({ day, rooms: roomDays });
  }

  const all = days.flatMap((d) => d.rooms.flatMap((r) => r.readings));
  return {
    startDay,
    endDay,
    isDrying: !dry.endedAt,
    length: dry.endedAt ? daysBetween(startDay, endDay) : days.length,
    isEstimated: Boolean(dry.start.isEstimated || dry.end?.isEstimated),
    days,
    rooms,
    ...rangesOf(all),
    dewPoint: dewPointRange(all),
    daysWithReadings: days.filter((d) =>
      d.rooms.some((r) => r.readings.length > 0),
    ).length,
  };
}

/**
 * What the server loads for a batch's dry: the rooms of every zone it moved to, and a time span
 * wide enough for any time zone. Undefined if it was never harvested.
 */
export function dryWindow(
  history: HistoryEvent[],
  now: Date,
): { zoneIds: string[]; from: Date; to: Date } | undefined {
  const dry = latestDry(history);
  if (!dry) return undefined;
  const slack = 36 * 3_600_000;
  const zoneIds = [
    ...new Set(
      history.flatMap((e) =>
        e.type === "moved" && e.zoneId ? [e.zoneId] : [],
      ),
    ),
  ];
  return {
    zoneIds,
    from: new Date(dry.startedAt.getTime() - slack),
    to: new Date((dry.endedAt ?? now).getTime() + slack),
  };
}

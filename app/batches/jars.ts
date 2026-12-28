import type { EventType } from "../../db/event-types";
import { JAR_ACTIONS, MAX_DETAIL, type Aspect, type JarAction } from "../../db/see-and-do";
import { dayIn } from "./event-time";
import { formatCalendarDay } from "./format-day";
import { formatGrams, parseWeight } from "./weights";

// Jars and bags in the cure (T314). A jar is part of its batch, known by the name in `detail`, like a
// followed sample. Its humidity is in `meter_reading`, a percent, and what's in it in `weight_grams`,
// which never counts for the batch's own weights. Used in the browser and on the server.

export type JarFields = { aspect: JarAction; detail: string | null; meterReading: number | null; weightGrams: number | null };
type JarEvent = {
  type: EventType;
  occurredAt: Date;
  aspect?: Aspect | null;
  detail?: string | null;
  meterReading?: number | null;
  weightGrams?: number | null;
};

const isAction = (aspect: unknown): aspect is JarAction => typeof aspect === "string" && Object.hasOwn(JAR_ACTIONS, aspect);
const keyOf = (name: string) => name.toLowerCase();

/** 'Jar "1", filled, 112 g (3.95 oz)', 'Jar "1", checked, 63%' or "Every jar, opened". */
export function jarTitle(e: Omit<JarEvent, "occurredAt">): string | undefined {
  if (e.type !== "jar" || !isAction(e.aspect)) return undefined;
  return [
    e.detail ? `Jar "${e.detail}"` : "Every jar",
    e.aspect,
    ...(e.meterReading == null ? [] : [`${e.meterReading}%`]),
    ...(e.weightGrams == null ? [] : [formatGrams(e.weightGrams)]),
  ].join(", ");
}

type At = { occurredAt: Date; isEstimated: boolean };
export type Jar = {
  name: string;
  /** Its latest fill. Undefined if that was undone. */
  filled?: At & { grams?: number };
  /** Since then, oldest first. */
  readings: (At & { humidity: number })[];
  opened: At[];
};

/** The jars filled since the batch was last in flower, so an older harvest's jar "1" is another one. */
export function jarsOf(history: (JarEvent & { isEstimated: boolean })[]): Jar[] {
  const flower = history.findLastIndex((e) => ["to_veg", "flipped", "flowering"].includes(e.type));
  const jars = new Map<string, Jar>();
  for (const e of history.slice(flower + 1)) {
    if (e.type !== "jar") continue;
    const at = { occurredAt: e.occurredAt, isEstimated: e.isEstimated };
    if (!e.detail) {
      for (const jar of jars.values()) jar.opened.push(at);
      continue;
    }
    const key = keyOf(e.detail);
    const jar = jars.get(key) ?? { name: e.detail, readings: [], opened: [] };
    if (e.aspect === "filled") {
      const filled = { ...at, grams: e.weightGrams ?? undefined };
      // Filled again: what was read before was other flower, or wetter. A first fill can come after what's
      // from the same day, once its date was fixed.
      jars.set(key, jar.filled ? { name: e.detail, filled, readings: [], opened: [] } : { ...jar, name: e.detail, filled });
      continue;
    }
    if (e.aspect === "opened") jar.opened.push(at);
    if (e.meterReading != null) jar.readings.push({ ...at, humidity: e.meterReading });
    jars.set(key, jar);
  }
  return [...jars.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
}

/** What a jar's latest humidity asks for. Nothing from 55% to 65%, where guides put a good cure. */
export function humidityAdvice(humidity: number): string | undefined {
  if (humidity > 70) return "Too wet. Take the buds out for half a day, check for mold, then close it and read it again.";
  if (humidity > 65) return "A bit wet. Open it longer and more often, and check for mold.";
  if (humidity < 55) return "Getting too dry. Open it less often. A humidity pack can help.";
  return undefined;
}

const filledBy = (events: JarEvent[], day: string, timeZone: string) =>
  new Set(events.flatMap((e) => (e.type === "jar" && e.aspect === "filled" && dayIn(timeZone, e.occurredAt) <= day ? [keyOf(e.detail!)] : [])));

/**
 * Why a jar's fill can't be undone, moved or renamed: what was logged on it later would be on a jar that
 * was never filled. `after` is how the batch's events would be.
 */
export function strandedJarError(after: JarEvent[], timeZone: string): string | undefined {
  for (const e of after) {
    if (e.type !== "jar" || e.aspect === "filled") continue;
    const day = dayIn(timeZone, e.occurredAt);
    if (unfilledError([e], after, day, timeZone)) {
      return `${e.detail ? `Jar "${e.detail}" was` : "Every jar was"} ${e.aspect} on ${formatCalendarDay(day)}, before any fill that would be left. Fix or undo that first.`;
    }
  }
  return undefined;
}

/** "Every jar" from a page that didn't have them all yet, e.g. one filled on another phone: only the ones it showed. */
export function onlyShown(rows: JarFields[], shown: string[], others: JarEvent[], day: string, timeZone: string): JarFields[] {
  const names = new Map(shown.map((n) => [keyOf(readName(n)), readName(n)]));
  if ([...filledBy(others, day, timeZone)].every((key) => names.has(key))) return rows;
  return rows.flatMap((row) => (row.detail ? [row] : [...names.values()].map((detail) => ({ ...row, detail }))));
}

/** Why an entry can't be saved: only a jar that was filled by that day can be opened or checked. `others` are its batch's other events. */
export function unfilledError(rows: Pick<JarEvent, "aspect" | "detail">[], others: JarEvent[], day: string, timeZone: string): string | undefined {
  const filled = filledBy(others, day, timeZone);
  for (const { aspect, detail } of rows) {
    if (aspect === "filled") continue;
    if (!detail && filled.size === 0) return "No jar was filled by that day. Log filling it first.";
    if (detail && !filled.has(keyOf(detail))) return `Jar "${detail}" wasn't filled by that day. Log filling it first, or pick another day.`;
  }
  return undefined;
}

function readHumidity(text: string): { value: number | null; error?: undefined } | { error: string } {
  const typed = text.trim().replace(",", ".").replace(/\s*%$/, "");
  if (!typed) return { value: null };
  const value = /^\d{1,3}(\.\d)?$/.test(typed) ? Number(typed) : NaN;
  return value >= 1 && value <= 100 ? { value } : { error: "Humidity is a percent from 1 to 100, e.g. 62." };
}
const readName = (text: string) => text.trim().replace(/\s+/g, " ");

type Read<T> = { value: T; error?: undefined } | { value?: undefined; error: string };

/** One jar: when it's filled, or when an entry is fixed. Always all four fields, so a fix empties what no longer fits. */
export function readJar(form: FormData): Read<JarFields> {
  const get = (name: string) => String(form.get(name) ?? "");
  const aspect = get("jarAction");
  if (!isAction(aspect)) return { error: "Pick what you did." };
  const detail = readName(get("jarName")) || null;
  if (detail && detail.length > MAX_DETAIL) return { error: `The name can't be longer than ${MAX_DETAIL} characters.` };
  if (!detail && aspect !== "opened") return { error: "Give the jar a name or number." };
  if (aspect === "filled") {
    const weight = parseWeight(get("jarWeight"));
    if (weight.error !== undefined) return { error: weight.error };
    return { value: { aspect, detail, meterReading: null, weightGrams: weight.grams } };
  }
  const humidity = readHumidity(get("jarHumidity"));
  if (humidity.error !== undefined) return { error: humidity.error };
  if (aspect === "checked" && humidity.value === null) return { error: "Type the humidity in the jar." };
  if (!detail && humidity.value !== null) return { error: "Say which jar that humidity is from." };
  return { value: { aspect, detail, meterReading: humidity.value, weightGrams: null } };
}

/**
 * The log form: one jar filled, or all of them listed, each with a humidity box and, when opening, a
 * tick. All ticked is one "every jar" entry, so opening ten jars twice a day doesn't fill the timeline.
 */
export function readJars(form: FormData): Read<JarFields[]> {
  if (form.get("jarAction") !== "opened" && form.get("jarAction") !== "checked") {
    const one = readJar(form);
    return one.error !== undefined ? { error: one.error } : { value: [one.value] };
  }
  const names = form.getAll("jar").map((n) => readName(String(n)));
  const typed = form.getAll("jarHumidity").map(String);
  if (names.length === 0 || names.length !== typed.length || names.some((n) => !n || n.length > MAX_DETAIL)) return { error: "Fill a jar first." };
  const ticked = new Set(form.get("jarAction") === "opened" ? form.getAll("jarOpened").map((n) => readName(String(n))) : []);
  const isEvery = names.length > 1 && names.every((n) => ticked.has(n));
  const rows: JarFields[] = isEvery ? [{ aspect: "opened", detail: null, meterReading: null, weightGrams: null }] : [];
  for (const [i, detail] of names.entries()) {
    const humidity = readHumidity(typed[i]);
    if (humidity.error !== undefined) return { error: `Jar "${detail}": ${humidity.error}` };
    const aspect = !isEvery && ticked.has(detail) ? "opened" : "checked";
    if (aspect === "opened" || humidity.value !== null) rows.push({ aspect, detail, meterReading: humidity.value, weightGrams: null });
  }
  if (rows.length === 0) return { error: form.get("jarAction") === "opened" ? "Tick the jars you opened." : "Type the humidity of at least one jar." };
  return { value: rows };
}

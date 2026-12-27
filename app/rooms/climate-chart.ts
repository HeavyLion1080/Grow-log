import { readingDay, type Measure, type RoomReading } from "./readings";
import { limitsOf, shownValues, type Limits, type Target } from "./targets";

// The numbers behind a room's graph (T188). Plain functions: climate-graph.tsx draws them.

const DAY_MS = 86_400_000;
/** Readings further apart than this aren't joined by a line, since nobody knows what was between. */
export const GAP_MS = 2 * DAY_MS;

export const RANGES = ["7", "30", "90", "all"] as const;
export type RangeName = (typeof RANGES)[number];

/** The range in the page's link (`?days=`), or the last 30 days. */
export function readRange(value: unknown): RangeName {
  return RANGES.find((r) => r === value) ?? "30";
}

/** The first calendar day of a range that ends today. Undefined for all of them. */
export function firstDayOf(range: RangeName, today: string): string | undefined {
  if (range === "all") return undefined;
  return new Date(Date.parse(`${today}T00:00:00Z`) - (Number(range) - 1) * DAY_MS).toISOString().slice(0, 10);
}

/** What the server loads for a range: wide enough for any time zone. The browser leaves out the rest. */
export function loadedFrom(range: RangeName, now: Date): Date | undefined {
  return range === "all" ? undefined : new Date(now.getTime() - (Number(range) + 1.5) * DAY_MS);
}

export type Point = { at: number; value: number };
/** A day's low and high. */
export type Bar = { at: number; low: number; high: number };
export type Series = { lines: Point[][]; bars: Bar[] };

/** One measure's readings: spot readings joined into lines, broken at a gap, and each day's low and high. */
export function seriesOf(readings: RoomReading[], measure: Measure, atOf: (r: RoomReading) => number): Series {
  const lines: Point[][] = [];
  const bars = new Map<number, Bar>();
  for (const r of readings.toSorted((a, b) => atOf(a) - atOf(b))) {
    const value = shownValues(r)[measure];
    if (value === undefined) continue;
    const at = atOf(r);
    if (r.kind !== "spot") {
      const bar = bars.get(at);
      bars.set(at, { at, low: Math.min(value, bar?.low ?? value), high: Math.max(value, bar?.high ?? value) });
      continue;
    }
    const line = lines.at(-1);
    if (line && at - line.at(-1)!.at <= GAP_MS) line.push({ at, value });
    else lines.push([{ at, value }]);
  }
  return { lines, bars: [...bars.values()] };
}

/** A target over the days it counted, cut to what the graph shows. */
export type Band = Limits & { from: number; to: number };

export function bandsOf(
  targets: Target[],
  measure: Measure,
  span: { from: number; to: number },
  startOf: (day: string) => number,
): Band[] {
  const sorted = targets.toSorted((a, b) => (a.fromDay < b.fromDay ? -1 : 1));
  return sorted.flatMap((t, i) => {
    const limits = limitsOf(t, measure);
    const next = sorted[i + 1];
    const from = Math.max(span.from, startOf(t.fromDay));
    const to = Math.min(span.to, next ? startOf(next.fromDay) : span.to);
    return (limits.low === undefined && limits.high === undefined) || from >= to ? [] : [{ ...limits, from, to }];
  });
}

/** Clean numbers for an axis that covers these values, 3 to 5 of them, e.g. 60, 70, 80. */
export function ticksFor(values: number[]): number[] {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  // A flat line still needs some room around it.
  const span = Math.max(high - low, Math.abs(high) * 0.02, 0.1);
  const rough = span / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough)!;
  const first = Math.floor(low / step + 1e-9);
  const last = Math.max(Math.ceil(high / step - 1e-9), first + 1);
  // Rounded, or 0.1 steps end up as 0.30000000000000004.
  return Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toFixed(4)));
}

/** The values an axis has to fit: the readings and the target. */
export function valuesOf({ lines, bars }: Series, bands: Band[]): number[] {
  return [
    ...lines.flat().map((p) => p.value),
    ...bars.flatMap((b) => [b.low, b.high]),
    ...bands.flatMap((b) => [b.low, b.high].filter((v) => v !== undefined)),
  ];
}

/** Readings of the range's days, by the device's calendar. */
export function inRange(readings: RoomReading[], firstDay: string | undefined, timeZone: string): RoomReading[] {
  return firstDay ? readings.filter((r) => readingDay(r, timeZone) >= firstDay) : readings;
}


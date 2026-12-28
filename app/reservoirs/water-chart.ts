import { dayIn } from "../batches/event-time";
import { daysBetween } from "../batches/day-counter";
import type { Point } from "../rooms/climate-chart";
import type { Fill } from "./fills";
import { gallonsText, type WaterReading } from "./reservoirs";

// The numbers behind a reservoir's graph (T280). Plain functions: water-graph.tsx draws them.

export type WaterMeasure = "ec" | "ph";
type SomeFill = Pick<Fill, "kind" | "filledAt" | "water"> & { gallons?: number | null };

/** The new fill a reading's water is from. At the very same minute only the fill's own reading is of the new water. */
function fillOf(r: WaterReading, newFills: SomeFill[]): SomeFill | undefined {
  return newFills.findLast((f) => f.filledAt < r.takenAt || (+f.filledAt === +r.takenAt && f.water?.readingId === r.id));
}

const newOnes = (fills: SomeFill[]) => fills.filter((f) => f.kind === "fill").toSorted((a, b) => +a.filledAt - +b.filledAt);

/**
 * One measure over time, with a line for each new fill, since that's other water. A top-up doesn't
 * break it, and neither does a gap of some days: a tank isn't measured every day, and it's the same mix.
 */
export function waterLines(readings: WaterReading[], fills: SomeFill[], measure: WaterMeasure): Point[][] {
  const newFills = newOnes(fills);
  const lines: { fill?: SomeFill; points: Point[] }[] = [];
  const order = (r: WaterReading) => newFills.indexOf(fillOf(r, newFills)!);
  for (const r of readings.toSorted((a, b) => +a.takenAt - +b.takenAt || order(a) - order(b))) {
    const value = r[measure];
    if (value === null) continue;
    const fill = fillOf(r, newFills);
    const point = { at: +r.takenAt, value };
    const line = lines.at(-1);
    if (line && line.fill === fill) line.points.push(point);
    else lines.push({ fill, points: [point] });
  }
  return lines.map((l) => l.points);
}

/** What the axis has to fit. pH gets at least half a point, so 5.8 to 5.9 doesn't look like a cliff. */
export function waterValues(lines: Point[][], measure: WaterMeasure): number[] {
  const values = lines.flat().map((p) => p.value);
  const middle = (Math.min(...values) + Math.max(...values)) / 2;
  const least = measure === "ph" ? 0.25 : 0.1;
  return [...values, Math.max(0, middle - least), middle + least];
}

/** "filled new", "topped up with 10 gallons", or how long after the last new fill it was measured. */
export function fillWords(r: WaterReading, fills: SomeFill[], timeZone: string): string | undefined {
  const own = fills.find((f) => f.water?.readingId === r.id);
  if (own?.kind === "fill") return "filled new";
  // An EC that drops says more next to how much was added.
  if (own) return own.gallons ? `topped up with ${gallonsText(own.gallons)}` : "topped up";
  const fill = fillOf(r, newOnes(fills));
  if (!fill) return undefined;
  const days = daysBetween(dayIn(timeZone, fill.filledAt), dayIn(timeZone, r.takenAt));
  return days === 0 ? "the day it was filled new" : `${days} ${days === 1 ? "day" : "days"} after a new fill`;
}

/** The readings from a calendar day on, on the device's calendar. */
export const waterFrom = (readings: WaterReading[], firstDay: string | undefined, timeZone: string) =>
  firstDay ? readings.filter((r) => dayIn(timeZone, r.takenAt) >= firstDay) : readings;

/** The readings a graph can show. Water temp alone has no dot. */
export const onGraph = (readings: WaterReading[]) => readings.filter((r) => r.ec !== null || r.ph !== null);

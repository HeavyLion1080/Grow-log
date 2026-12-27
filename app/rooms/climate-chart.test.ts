import { describe, expect, it } from "vitest";
import { bandsOf, firstDayOf, readRange, seriesOf, ticksFor } from "./climate-chart";
import type { RoomReading } from "./readings";
import type { Target } from "./targets";

const reading = (iso: string, tempC: number | null, kind: RoomReading["kind"] = "spot", humidity: number | null = null): RoomReading => ({ id: iso + kind, roomId: "r1", takenAt: new Date(iso), kind, tempC, humidity });
const atOf = (r: RoomReading) => r.takenAt.getTime();
const startOf = (day: string) => Date.parse(`${day}T00:00:00Z`);

it("reads the range from the link", () => {
  expect(readRange("7")).toBe("7");
  expect(readRange(undefined)).toBe("30");
  expect(readRange(["7", "30"])).toBe("30");
  expect(firstDayOf("7", "2026-12-26")).toBe("2026-12-20");
  expect(firstDayOf("all", "2026-12-26")).toBeUndefined();
});

describe("seriesOf", () => {
  it("breaks the line where readings are more than 2 days apart", () => {
    const list = [reading("2026-12-05T12:00:00Z", 22), reading("2026-12-01T12:00:00Z", 20), reading("2026-12-03T12:00:00Z", 21), reading("2026-12-08T12:00:00Z", 23)];
    expect(seriesOf(list, "temp", atOf).lines.map((l) => l.map((p) => p.value))).toEqual([[68, 69.8, 71.6], [73.4]]);
  });
  it("puts a day's low and high in one bar, and none for VPD", () => {
    const list = [reading("2026-12-05T12:00:00Z", 20, "day_low", 50), reading("2026-12-05T12:00:00Z", 25, "day_high", 60)];
    expect(seriesOf(list, "temp", atOf)).toEqual({ lines: [], bars: [{ at: startOf("2026-12-05") + 43_200_000, low: 68, high: 77 }] });
    expect(seriesOf(list, "vpd", atOf)).toEqual({ lines: [], bars: [] });
  });
});

it("draws each target over its own days only", () => {
  const target = (fromDay: string, humidityHigh: number | null) => ({ id: fromDay, roomId: "r1", fromDay, humidityHigh, humidityLow: null, tempLowC: null, tempHighC: null, vpdLow: null, vpdHigh: null, dewPointLowC: null, dewPointHighC: null }) as Target;
  const span = { from: startOf("2026-12-10"), to: startOf("2026-12-31") };
  const list = [target("2026-12-25", null), target("2026-12-20", 50), target("2026-12-01", 60)];
  expect(bandsOf(list, "humidity", span, startOf)).toEqual([
    { low: undefined, high: 60, from: startOf("2026-12-10"), to: startOf("2026-12-20") },
    { low: undefined, high: 50, from: startOf("2026-12-20"), to: startOf("2026-12-25") },
  ]);
  expect(bandsOf(list, "temp", span, startOf)).toEqual([]);
});

it("picks clean axis numbers that cover every value", () => {
  expect(ticksFor([61, 78])).toEqual([60, 70, 80]);
  expect(ticksFor([0.85, 1.42])).toEqual([0.8, 1, 1.2, 1.4, 1.6]);
  for (const values of [[60], [0], [100, 100], [0.3, 0.31], [-4, 140]]) {
    const ticks = ticksFor(values);
    expect(ticks.length).toBeGreaterThanOrEqual(2);
    expect(ticks.length).toBeLessThanOrEqual(6);
    expect(ticks[0]).toBeLessThanOrEqual(Math.min(...values));
    expect(ticks.at(-1)).toBeGreaterThanOrEqual(Math.max(...values));
  }
});

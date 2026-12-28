import { describe, expect, it } from "vitest";
import { fillWords, onGraph, waterFrom, waterLines, waterValues } from "./water-chart";

const at = (day: number, hour = 12) => new Date(Date.UTC(2026, 11, day, hour));
const reading = (id: string, takenAt: Date, ec: number | null, ph: number | null = 5.8) => ({ id, reservoirId: "r", takenAt, ec, ph, waterTempC: null });
const fill = (kind: "fill" | "top_up", filledAt: Date, readingId?: string) => ({
  kind,
  filledAt,
  water: readingId ? { readingId, ec: 2, ph: 5.8, waterTempC: null } : null,
});
const values = (lines: { value: number }[][]) => lines.map((l) => l.map((p) => p.value));

describe("waterLines", () => {
  it("starts a line at each new fill, not at a top-up or a gap", () => {
    const readings = [reading("d", at(20), 2.1), reading("a", at(1), 2.4), reading("b", at(9), 2.6), reading("c", at(15), 2)];
    const fills = [fill("fill", at(15), "c"), fill("top_up", at(5)), fill("fill", at(1, 8))];
    expect(values(waterLines(readings, fills, "ec"))).toEqual([[2.4, 2.6], [2, 2.1]]);
    expect(values(waterLines(readings, [], "ec"))).toEqual([[2.4, 2.6, 2, 2.1]]);
  });

  it("only counts the fill's own reading as the new water in the same minute", () => {
    const readings = [reading("new", at(5), 2), reading("old", at(5), 2.9), reading("a", at(3), 2.7)];
    expect(values(waterLines(readings, [fill("fill", at(5), "new")], "ec"))).toEqual([[2.7, 2.9], [2]]);
  });

  it("skips a reading without the number, and keeps the line", () => {
    const readings = [reading("a", at(1), 2), reading("b", at(2), null), reading("c", at(3), 2.2)];
    expect(values(waterLines(readings, [], "ec"))).toEqual([[2, 2.2]]);
    expect(onGraph([reading("t", at(1), null, null), ...readings])).toHaveLength(3);
  });
});

describe("waterFrom", () => {
  it("cuts on the device's calendar, so a late evening counts for its own day", () => {
    // 11 PM on Dec 4 in New York is already Dec 5 in UTC.
    const readings = [reading("on", at(5, 12), 2), reading("eve", at(5, 4), 2)];
    expect(waterFrom(readings, "2026-12-05", "America/New_York").map((r) => r.id)).toEqual(["on"]);
    expect(waterFrom(readings, "2026-12-05", "UTC")).toHaveLength(2);
    expect(waterFrom(readings, undefined, "UTC")).toHaveLength(2);
  });
});

describe("waterValues", () => {
  it("gives a flat pH some room", () => {
    const all = waterValues([[{ at: 1, value: 5.8 }, { at: 2, value: 5.9 }]], "ph");
    expect(Math.max(...all) - Math.min(...all)).toBeCloseTo(0.5);
    expect(Math.min(...waterValues([[{ at: 1, value: 0 }]], "ec"))).toBe(0);
  });
});

describe("fillWords", () => {
  const fills = [fill("top_up", at(8), "t"), fill("fill", at(5), "f")];
  it("says what the water had been through", () => {
    const words = (id: string, when: Date) => fillWords(reading(id, when, 2), fills, "UTC");
    expect(words("f", at(5))).toBe("filled new");
    expect(words("t", at(8))).toBe("topped up");
    expect(fillWords(reading("t", at(8), 2), [{ ...fills[0], gallons: 10 }], "UTC")).toBe("topped up with 10 gallons");
    expect(words("x", at(5, 14))).toBe("the day it was filled new");
    expect(words("x", at(6))).toBe("1 day after a new fill");
    // Earlier that day was still the old water.
    expect(words("x", at(5, 9))).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { harvestFrom, lastSprays, readLabels, tooSoon, type SprayLabel } from "./sprays";

const at = (day: number) => new Date(Date.UTC(2026, 11, day, 12));
const event = (id: string, day: number, replacesEventId: string | null = null) => ({ id, occurredAt: at(day), replacesEventId });
const labels: SprayLabel[] = [{ name: "Neem", reentryHours: 4, harvestDays: 7 }];
const turns = [
  { products: ["neem", "Soap"], eventIds: ["a"] },
  { products: ["Neem"], eventIds: ["b"] },
  { products: ["Sulfur"], eventIds: ["gone"] },
];

describe("lastSprays", () => {
  it("keeps the last time of each product, with its label by name", () => {
    const history = [event("a", 1), event("b", 5), event("other", 9)];
    expect(lastSprays(history, history, turns, labels)).toEqual([
      { product: "Neem", at: at(5), reentryHours: 4, harvestDays: 7 },
      { product: "Soap", at: at(1), reentryHours: null, harvestDays: null },
    ]);
  });
  it("follows a fixed date, and drops what was taken back", () => {
    const all = [event("a", 1), event("a2", 3, "a"), event("gone", 4)];
    expect(lastSprays([all[1]], all, turns, labels).map((s) => [s.product, +s.at])).toEqual([["neem", +at(3)], ["Soap", +at(3)]]);
  });
});

it("warns until the day the label allows, not for a harvest from before the spray", () => {
  const sprays = lastSprays([event("b", 5)], [], turns, labels);
  expect(harvestFrom(sprays[0], "UTC")).toBe("2026-12-12");
  expect(["2026-12-04", "2026-12-05", "2026-12-11", "2026-12-12"].map((d) => tooSoon(sprays, d, "UTC").length)).toEqual([0, 1, 1, 0]);
  expect(tooSoon([{ ...sprays[0], harvestDays: null }], "2026-12-05", "UTC")).toEqual([]);
});

it("reads the labels", () => {
  expect(readLabels({ names: ["Neem"], hours: ["4"], days: [""] })).toEqual({ labels: [{ name: "Neem", reentryHours: 4, harvestDays: null }] });
  expect(readLabels({ names: ["Neem"], hours: ["1.5"], days: ["7"] }).error).toContain("whole number");
  expect(readLabels({ names: ["Neem"], hours: ["4"], days: ["121"] }).error).toContain("from 0 to 120");
});

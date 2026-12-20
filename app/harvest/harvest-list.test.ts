import { expect, test } from "vitest";
import { byZone, harvestedOn, matches } from "./harvest-list";

test("a search finds a batch by any of its words, in any order", () => {
  const batch = { name: "OG Kush #4", label: "Jan clones" };
  expect(matches("", batch)).toBe(true);
  expect(matches("kush 4", batch)).toBe(true);
  expect(matches(" jan OG ", batch)).toBe(true);
  expect(matches("kush 5", batch)).toBe(false);
});

test("groups by zone in the order given, sorted by name, with no zone last", () => {
  const batch = (name: string, zoneId?: string) => ({ id: name, name, label: "", zoneId });
  const groups = byZone(
    [batch("OG #10", "a1"), batch("Lost"), batch("OG #2", "a1"), batch("Gelato #1", "a2")],
    [
      { id: "a1", name: "A1" },
      { id: "empty", name: "Empty" },
      { id: "a2", name: "A2" },
    ],
  );
  expect(groups.map((g) => [g.name, g.batches.map((b) => b.name)])).toEqual([
    ["A1", ["OG #2", "OG #10"]],
    ["A2", ["Gelato #1"]],
    ["No zone yet", ["Lost"]],
  ]);
});

test("harvests go by the grower's calendar day, newest first", () => {
  const at = (id: string, time: string) => ({ id, occurredAt: new Date(time) });
  const harvests = [
    at("noon", "2026-12-31T17:00:00Z"),
    // Still Dec 31 in New York.
    at("late", "2027-01-01T03:00:00Z"),
    at("next day", "2027-01-01T15:00:00Z"),
  ];
  expect(harvestedOn(harvests, "2026-12-31", "America/New_York").map((h) => h.id)).toEqual([
    "late",
    "noon",
  ]);
});

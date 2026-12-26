import { describe, expect, test } from "vitest";
import type { EventType } from "@/db/event-types";
import { voidBlocker, zoneFixBlocker } from "./batch-status";
import { sameZoneWarning, zoneFixOutcome, zoneFixPlace } from "./zone-fix";

const noon = new Date("2026-12-01T12:00:00Z");
const later = new Date("2026-12-05T12:00:00Z");
const event = (type: EventType, occurredAt: Date, zoneId: string | null = null) => ({
  type,
  occurredAt,
  zoneId,
});

describe("zoneFixPlace", () => {
  test("keeps its time if nothing else comes after it at that time", () => {
    const move = event("moved", noon);
    const own = [event("sown", noon), move, event("to_veg", later)];
    expect(zoneFixPlace(own, move)).toEqual({ occurredAt: noon, keepsCreatedAt: false });
  });

  test("goes 1 ms before a later event at the same time", () => {
    const move = event("moved", later);
    const own = [event("sown", noon), move, event("moved", later)];
    expect(zoneFixPlace(own, move)).toEqual({
      occurredAt: new Date(later.getTime() - 1),
      keepsCreatedAt: false,
    });
  });

  test("never goes before a start at the same time", () => {
    const move = event("moved", noon);
    const own = [event("sown", noon), move, event("moved", noon)];
    expect(zoneFixPlace(own, move)).toEqual({ occurredAt: noon, keepsCreatedAt: true });
  });
});

describe("sameZoneWarning", () => {
  const first = event("moved", noon, "a1");
  const second = event("moved", later, "b1");
  const third = event("moved", later, "a1");
  const own = [event("sown", noon), first, second, event("to_veg", later), third];

  test("names the move that already goes there", () => {
    expect(sameZoneWarning(own, first, "b1", "Veg · B1")).toBe(
      "The move after this one also goes to Veg · B1.",
    );
    expect(sameZoneWarning(own, third, "b1", "Veg · B1")).toBe(
      "The move before this one also goes to Veg · B1.",
    );
    expect(sameZoneWarning(own, second, "a1", "Veg · A1")).toBe(
      "The moves before and after this one also go to Veg · A1.",
    );
  });

  test("says nothing about any other zone, or an only move", () => {
    expect(sameZoneWarning(own, first, "c1", "Veg · C1")).toBeUndefined();
    expect(sameZoneWarning([first], first, "c1", "Veg · C1")).toBeUndefined();
  });
});

describe("zoneFixBlocker", () => {
  const types = (...all: EventType[]) => all.map((type) => ({ type }));

  test("allows a batch's only move, which can't be voided", () => {
    expect(zoneFixBlocker("moved")).toBeUndefined();
    expect(voidBlocker("moved", types("sown", "moved"))).toContain("Wrong zone");
  });

  test("refuses other events, not moves on a batch that was split (T51)", () => {
    expect(zoneFixBlocker("sown")).toBe("Only moves have a zone.");
    expect(zoneFixBlocker("moved")).toBeUndefined();
  });
});

describe("zoneFixOutcome (T51)", () => {
  const e = (type: string) => ({ type });
  test("a split original's current zone never changes, nor one that moved again since", () => {
    const first = e("moved");
    expect(zoneFixOutcome([e("sown"), first, e("split")], first)).toBe("split");
    expect(zoneFixOutcome([e("sown"), first, e("moved")], first)).toBe("movedAgain");
    expect(zoneFixOutcome([e("sown"), first, e("flipped")], first)).toBe("current");
  });
});

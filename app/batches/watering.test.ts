import { describe, expect, it } from "vitest";
import { canWater, couldWater, earlierWatering, gallonsToMix, readWatering, sameAgain, wateringTitle, type WateringInfo } from "./watering";

const read = (fields: Record<string, string>) => readWatering((name) => fields[name] ?? "");
const none = { amount: null, unit: null, measuredAs: null, ec: null, ph: null, runoffEc: null, runoffPh: null, runoffPercent: null };

describe("readWatering", () => {
  it("takes nothing but the watering itself", () => {
    expect(read({ unit: "gal", measuredAs: "per_plant" })).toEqual(none);
  });
  it("reads an amount and both pairs of numbers", () => {
    expect(read({ amount: "200", unit: "ml", measuredAs: "per_plant", ec: "2.4", ph: "5.8", runoffEc: "2.8" })).toEqual({
      amount: 200, unit: "ml", measuredAs: "per_plant", ec: 2.4, ph: 5.8, runoffEc: 2.8, runoffPh: null, runoffPercent: null,
    });
  });
  it("refuses what can't be", () => {
    expect(read({ amount: "2", unit: "cups", measuredAs: "total" }).error).toBe("Pick gal, L or ml.");
    expect(read({ amount: "2", unit: "gal" }).error).toMatch(/each plant/);
    expect(read({ amount: "0", unit: "gal", measuredAs: "total" }).error).toMatch(/^How much must be/);
    expect(read({ runoffPercent: "12.5" }).error).toMatch(/whole number/);
    expect(read({ runoffPercent: "101" }).error).toMatch(/from 0 to 100/);
    expect(read({ runoffEc: "1200" }).error).toMatch(/^Runoff: Type EC in mS\/cm/);
  });
});

it("says what a watering was", () => {
  const w: WateringInfo = { ...none, id: "w", recipeId: null, batches: 6 };
  expect(wateringTitle(undefined)).toBe("Watered");
  expect(wateringTitle(w)).toBe("Watered");
  expect(wateringTitle({ ...w, amount: 1, unit: "gal", measuredAs: "per_plant", recipe: "Bloom", ec: 2.4, ph: 5.8, runoffEc: 2.8 })).toBe(
    "Watered 1 gal a plant with Bloom · EC 2.4, pH 5.8 · runoff EC 2.8",
  );
  expect(wateringTitle({ ...w, runoffPercent: 15, runoffPh: 6.1 })).toBe("Watered · runoff 15%, pH 6.1");
  expect(wateringTitle({ ...w, amount: 20, unit: "gal", measuredAs: "total" })).toBe("Watered 20 gal over 6 batches");
  expect(wateringTitle({ ...w, amount: 20, unit: "gal", measuredAs: "total", batches: 1 })).toBe("Watered 20 gal in total");
});

it("works out how much to mix", () => {
  expect(gallonsToMix({ amount: 0.5, unit: "gal", measuredAs: "per_plant" }, 24)).toBe(12);
  expect(gallonsToMix({ amount: 20, unit: "gal", measuredAs: "total" }, 24)).toBe(20);
  expect(gallonsToMix({ amount: 200, unit: "ml", measuredAs: "per_plant" }, 19)).toBeCloseTo(1.004, 3);
});

it("only waters what's growing", () => {
  expect(canWater({ stage: "Veg", plantCount: 1 })).toBe(true);
  expect(canWater({ stage: "Veg", plantCount: 0 })).toBe(false);
  expect(canWater({ stage: "Drying", plantCount: 4 })).toBe(false);
});

describe("earlierWatering (T297)", () => {
  const w = (more: Partial<WateringInfo>) => ({ type: "watered", watering: { ...none, id: "w", recipeId: null, amount: 1, unit: "gal" as const, measuredAs: "per_plant" as const, batches: 1, ...more } });
  const feed = w({ recipeId: "r", recipe: "Bloom" });
  const plain = w({});
  const bare = w({ amount: null, unit: null, measuredAs: null });
  it("finds the last different one", () => {
    expect(earlierWatering([feed, plain])).toBe(feed);
    expect(earlierWatering([feed, plain, plain, { type: "note" }])).toBe(feed);
    expect(earlierWatering([plain, plain])).toBeUndefined();
    expect(earlierWatering([feed])).toBeUndefined();
    expect(earlierWatering([])).toBeUndefined();
  });
  it("skips one with nothing to copy, and looks past an edited recipe", () => {
    expect(earlierWatering([feed, bare, plain])).toBe(feed);
    expect(earlierWatering([feed, bare])).toBe(feed);
    expect(earlierWatering([plain, feed, w({ recipeId: "r2", recipe: "Bloom" })])).toBe(plain);
  });
});

describe("sameAgain (T285)", () => {
  const w = (more: Partial<WateringInfo> = {}): WateringInfo => ({ ...none, id: "w", recipeId: "r", recipe: "Bloom", amount: 20, unit: "gal", measuredAs: "total", batches: 2, ...more });
  const day = (n: number) => new Date(Date.UTC(2026, 11, n, 12));
  const b = (watering?: WateringInfo, isOwn = true, n = 5) => ({ lastWatered: { occurredAt: day(n), isOwn, watering } });

  it("fills in what they all had, without what was measured", () => {
    const again = sameAgain([b(w({ ec: 2.4 })), b(w({ ec: 2.4 }))]);
    expect(again).toEqual({ amount: 20, unit: "gal", measuredAs: "total", recipeId: "r", text: "20 gal over 2 batches with Bloom", occurredAt: day(5) });
  });

  it("offers a total only for the batches it was for", () => {
    expect(sameAgain([b(w())])).toBeUndefined();
    expect(sameAgain([b(w()), b(w({ id: "other" }))])).toBeUndefined();
    // Two parts of a batch that was split since both have it, but only one could.
    expect(sameAgain([b(w(), false), b(w())])).toBeUndefined();
  });

  it("offers the same for each plant, also from two waterings, by the newest", () => {
    const each = w({ measuredAs: "per_plant", amount: 1 });
    expect(sameAgain([b(each)])?.text).toBe("1 gal a plant with Bloom");
    expect(sameAgain([b(each), b({ ...each, id: "x" }, false, 7)])?.occurredAt).toEqual(day(7));
    expect(sameAgain([b(each), b({ ...each, recipeId: "s" })])).toBeUndefined();
  });

  it("offers nothing without batches, a watering or anything to copy", () => {
    expect(sameAgain([])).toBeUndefined();
    expect(sameAgain([b(w()), {}])).toBeUndefined();
    expect(sameAgain([b(w({ amount: null, unit: null, measuredAs: null, recipeId: null, recipe: undefined }))])).toBeUndefined();
  });
});

it("lists a drying batch only for a day before its harvest (T285)", () => {
  const cut = { stage: "Drying" as const, plantCount: 4, stageStartedAt: new Date("2026-12-10T03:00:00Z") };
  // Still Dec 9 in New York.
  expect(couldWater(cut, "2026-12-08", "America/New_York")).toBe(true);
  expect(couldWater(cut, "2026-12-09", "America/New_York")).toBe(false);
  expect(couldWater(cut, "", "UTC")).toBe(false);
  expect(couldWater({ ...cut, plantCount: 0 }, "2026-12-08", "UTC")).toBe(false);
  expect(couldWater({ ...cut, stage: "Dried" }, "2026-12-08", "UTC")).toBe(false);
  expect(couldWater({ stage: "Veg", plantCount: 1 }, "2026-12-20", "UTC")).toBe(true);
});

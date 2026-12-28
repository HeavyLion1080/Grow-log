import { describe, expect, it } from "vitest";
import { canWater, gallonsToMix, readWatering, wateringTitle, type WateringInfo } from "./watering";

const read = (fields: Record<string, string>) => readWatering((name) => fields[name] ?? "");
const none = { amount: null, unit: null, measuredAs: null, ec: null, ph: null, runoffEc: null, runoffPh: null };

describe("readWatering", () => {
  it("takes nothing but the watering itself", () => {
    expect(read({ unit: "gal", measuredAs: "per_plant" })).toEqual(none);
  });
  it("reads an amount and both pairs of numbers", () => {
    expect(read({ amount: "200", unit: "ml", measuredAs: "per_plant", ec: "2.4", ph: "5.8", runoffEc: "2.8" })).toEqual({
      amount: 200, unit: "ml", measuredAs: "per_plant", ec: 2.4, ph: 5.8, runoffEc: 2.8, runoffPh: null,
    });
  });
  it("refuses what can't be", () => {
    expect(read({ amount: "2", unit: "cups", measuredAs: "total" }).error).toBe("Pick gal, L or ml.");
    expect(read({ amount: "2", unit: "gal" }).error).toMatch(/each plant/);
    expect(read({ amount: "0", unit: "gal", measuredAs: "total" }).error).toMatch(/^How much must be/);
    expect(read({ runoffEc: "1200" }).error).toMatch(/^Runoff: Type EC in mS\/cm/);
  });
});

it("says what a watering was", () => {
  const w: WateringInfo = { ...none, batches: 6 };
  expect(wateringTitle(undefined)).toBe("Watered");
  expect(wateringTitle(w)).toBe("Watered");
  expect(wateringTitle({ ...w, amount: 1, unit: "gal", measuredAs: "per_plant", recipe: "Bloom", ec: 2.4, ph: 5.8, runoffEc: 2.8 })).toBe(
    "Watered 1 gal a plant with Bloom · EC 2.4, pH 5.8 · runoff EC 2.8",
  );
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

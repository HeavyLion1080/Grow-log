import { describe, expect, test } from "vitest";
import type { EventType } from "@/db/event-types";
import { currentHarvest, readWeight, wetWeight, wetWeightText, type Weight } from "./harvest-weight";

describe("readWeight", () => {
  test("takes whole grams and one decimal", () => {
    expect(readWeight(" 412 ")).toEqual({ grams: 412 });
    expect(readWeight("412.5")).toEqual({ grams: 412.5 });
    expect(readWeight(".5")).toEqual({ grams: 0.5 });
    expect(readWeight("1000000")).toEqual({ grams: 1_000_000 });
  });

  test("refuses an empty box, zero, too many decimals, a typo and too much", () => {
    const wrong = ["", " ", "0", "0.0", "-5", "412.55", "1,200", "4e2", "41w", ".", "NaN", "1000000.1"];
    for (const text of wrong) expect(readWeight(text).error, text).toBeTruthy();
  });
});

test("wetWeightText says what was weighed", () => {
  expect(wetWeightText({ weightGrams: 1204.5, weighedAs: "buds_only" })).toBe(
    "1,204.5 g wet, buds only",
  );
  expect(wetWeightText({ weightGrams: null, weighedAs: null })).toBeUndefined();
});

describe("currentHarvest", () => {
  const harvestIndex = (...types: EventType[]) =>
    currentHarvest(types.map((type, i) => ({ type, i })))?.i;

  test("a batch stays harvested while it dries, moves, and is archived", () => {
    expect(harvestIndex("flipped", "harvested", "moved", "dry_done", "archived")).toBe(1);
  });

  test("not before a harvest, or once it grows again after one", () => {
    expect(harvestIndex("cloned", "flipped")).toBeUndefined();
    expect(harvestIndex("flipped", "harvested", "to_veg", "flipped")).toBeUndefined();
    expect(harvestIndex("flipped", "harvested", "to_veg", "flipped", "harvested")).toBe(4);
  });
});

describe("wetWeight", () => {
  const event = (
    type: EventType,
    lossCount: number | null = null,
    weight: Weight = { weightGrams: null, weighedAs: null },
  ) => ({ type, lossCount, ...weight });
  const harvest = event("harvested", null, { weightGrams: 4000, weighedAs: "whole_plant" });

  test("counts the plants at harvest, not those lost while drying", () => {
    const own = [event("flipped"), event("loss", 2), harvest, event("loss", 3)];
    expect(wetWeight(10, own)).toEqual({
      weightGrams: 4000,
      weighedAs: "whole_plant",
      plantCount: 8,
    });
  });

  test("none without a harvest, or if it wasn't weighed", () => {
    expect(wetWeight(10, [event("flipped")])).toBeUndefined();
    expect(wetWeight(10, [event("harvested")])).toBeUndefined();
  });
});

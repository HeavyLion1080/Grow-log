import { describe, expect, it, test } from "vitest";
import type { EventType } from "@/db/event-types";
import { asksForHarvest, beforeFlowerError, harvestCheck, harvestKey, strainsOf } from "./harvest";

describe("harvestCheck", () => {
  test.each([
    ["Flower", 1, "harvest"],
    ["Flower", 0, "no plants"],
    ["Drying", 1, "already harvested"],
    ["Dried", 1, "already harvested"],
    // Harvested, so that's what's said, also if it has no plants left.
    ["Drying", 0, "already harvested"],
    ["Veg", 1, "not in flower"],
    ["Archived", 1, "not in flower"],
    [undefined, 1, "not in flower"],
  ] as const)("%s with %d plants: %s", (stage, plantCount, expected) => {
    expect(harvestCheck({ stage, plantCount })).toBe(expected);
  });
});

describe("asksForHarvest", () => {
  const list = (...types: EventType[]) =>
    types.map((type) => ({ type, zoneId: type === "moved" ? "z" : null, lossCount: null }));
  const flower = { stage: "Flower", plantCount: 4 } as const;

  it("asks for a batch still in flower, also an autoflower", () => {
    expect(asksForHarvest(flower, 4, list("cloned", "moved", "to_veg", "flipped"), [])).toBe(true);
    expect(asksForHarvest(flower, 4, list("sown", "moved", "flowering"), [])).toBe(true);
  });

  it("still asks if only a note or a move comes after it", () => {
    expect(asksForHarvest(flower, 4, list("sown", "flowering"), list("note", "moved"))).toBe(true);
  });

  it("doesn't ask if it's harvested, not in flower yet, or has no plants", () => {
    const before = list("sown", "flowering");
    expect(asksForHarvest({ stage: "Drying", plantCount: 4 }, 4, before, [])).toBe(false);
    expect(asksForHarvest({ stage: "Veg", plantCount: 4 }, 4, list("sown", "to_veg"), [])).toBe(false);
    expect(asksForHarvest({ stage: "Flower", plantCount: 0 }, 4, before, [])).toBe(false);
  });

  it("doesn't ask for a move from before it was in flower", () => {
    expect(asksForHarvest(flower, 4, list("sown", "to_veg"), list("flipped"))).toBe(false);
    // Went back to veg and was flipped again: a harvest in between would be wrong.
    expect(asksForHarvest(flower, 4, list("sown", "flipped"), list("to_veg", "flipped"))).toBe(false);
  });
});

it("gives the same batches the same key in any order", () => {
  expect(harvestKey("2026-12-21", ["b", "a"])).toBe(harvestKey("2026-12-21", ["a", "b"]));
  expect(harvestKey("2026-12-21", ["a"])).not.toBe(harvestKey("2026-12-20", ["a"]));
});

it("says to fix a guessed flower date first", () => {
  expect(beforeFlowerError("Dec 2, 2026", true)).toContain("only a guess");
  expect(beforeFlowerError("Dec 2, 2026", false)).not.toContain("guess");
});

describe("strainsOf", () => {
  const batch = (id: string, strainId: string, strainName: string, breeder = "HSO") => ({
    id, strainId, strainName, breeder,
  });

  it("groups batches by strain, by name", () => {
    expect(
      strainsOf([batch("1", "z", "Zkittlez"), batch("2", "b", "blue Dream"), batch("3", "z", "Zkittlez")]),
    ).toEqual([
      { id: "b", name: "blue Dream", batchIds: ["2"] },
      { id: "z", name: "Zkittlez", batchIds: ["1", "3"] },
    ]);
  });

  it("tells apart two strains with one name by their breeder", () => {
    expect(
      strainsOf([batch("1", "a", "Gelato", "X"), batch("2", "b", "gelato", "Y")]).map((s) => s.name),
    ).toEqual(["Gelato (X)", "gelato (Y)"]);
  });
});

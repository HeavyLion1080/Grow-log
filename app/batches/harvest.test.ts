import { describe, expect, it, test } from "vitest";
import { beforeFlowerError, harvestCheck, strainsOf } from "./harvest";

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

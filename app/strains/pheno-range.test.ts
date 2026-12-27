import { describe, expect, it } from "vitest";
import { farAbove, farWarning, phenoNumbers, phenoRange, takenError } from "./pheno-range";

describe("phenoNumbers", () => {
  it.each([
    ["1, 7, 17", [1, 7, 17]],
    ["17,1 7", [1, 7, 17]],
    ["13 to 22", [13, 14, 15, 16, 17, 18, 19, 20, 21, 22]],
    ["13 TO 15", [13, 14, 15]],
    ["13-15", [13, 14, 15]],
    ["13 - 15", [13, 14, 15]],
    ["13–15", [13, 14, 15]],
    ["13 — 15", [13, 14, 15]],
    ["#7", [7]],
    ["#13-#15", [13, 14, 15]],
    ["1-3, 9", [1, 2, 3, 9]],
    ["  33  ", [33]],
    ["5 to 5", [5]],
    ["9999", [9999]],
  ])("%j is %j", (typed, numbers) => expect(phenoNumbers(typed)).toEqual(numbers));

  it.each([
    ["", "Type the pheno numbers, e.g. 13 to 22, or 1, 7, 17."],
    ["0", 'Pheno number "0" must be a whole number of 1 or more.'],
    ["10000", "Pheno numbers go up to #9999."],
    ["9990 to 10005", "Pheno numbers go up to #9999."],
    ["22 to 13", '"22-13" goes down. Write the lower number first.'],
    ["seven", '"seven" isn\'t a pheno number. Type e.g. 13 to 22, or 1, 7, 17.'],
    ["1.5", '"1.5" isn\'t a pheno number. Type e.g. 13 to 22, or 1, 7, 17.'],
    ["1, 7, 7", "#7 is listed twice."],
    ["1-5, 3-6", "#3, #4, #5 are listed twice."],
    ["1 to 101", "You can add up to 100 phenos at a time."],
    ["1-60, 61-101", "You can add up to 100 phenos at a time."],
  ])("refuses %j", (typed, error) => expect(phenoNumbers(typed)).toBe(error));
});

describe("phenoRange", () => {
  it("stops at #9999", () => {
    expect(phenoRange(9999, 1)).toEqual([9999]);
    expect(phenoRange(9999, 2)).toBe("Pheno numbers go up to #9999.");
  });
});

describe("taken numbers", () => {
  it("names one, with what to do for a cut", () => {
    expect(takenError("Grape", [7])).toBe(
      "Grape already has #7. A new seed is a different plant, so it needs its own number. If this is a cut of #7, add a batch on Grape #7 instead. Nothing was added.",
    );
  });

  it("names several", () => {
    expect(takenError("Grape", [1, 7])).toBe(
      "Grape already has #1 and #7. A new seed is a different plant, so it needs its own number. If one is a cut of a pheno you have, add a batch on that pheno instead. Nothing was added.",
    );
  });
});

describe("numbers far past the next one", () => {
  it("asks only about those more than 100 past it", () => {
    expect(farAbove([13, 113, 114], 13)).toEqual([114]);
    expect(farWarning([13, 14], 13)).toBeUndefined();
    expect(farWarning([101], 1)).toBeUndefined();
    expect(farWarning([1, 7, 1700], 11)).toBe(
      "#1700 is far past the next new number, #11. Seed pops will go on after #1700 from then on, and a number that has had a batch can't be removed. If it's a cut you got from someone, tick the box for outside cuts instead. Add it anyway?",
    );
    expect(farWarning([500, 501], 1)).toBe(
      "#500 and #501 are far past the next new number, #1. Seed pops will go on after #501 from then on, and a number that has had a batch can't be removed. If they're cuts you got from someone, tick the box for outside cuts instead. Add them anyway?",
    );
  });
});

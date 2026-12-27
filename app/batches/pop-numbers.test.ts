import { describe, expect, it } from "vitest";
import {
  exampleRange,
  nextPhenoNumber,
  numberList,
  phenoNumbering,
  popAdded,
  popNumbers,
  popPreview,
} from "./pop-numbers";

const phenos = (...numbers: number[]) => numbers.map((number) => ({ id: `p${number}`, number, isCut: false }));
const cuts = (...numbers: number[]) => phenos(...numbers).map((p) => ({ ...p, isCut: true }));
const sown = (...numbers: number[]) => new Set(numbers.map((n) => `p${n}`));
const after = (lastSeed: number, ...taken: number[]) => ({ lastSeed, taken });

describe("phenoNumbering (T206)", () => {
  it("leaves out cuts on a strain added as a clone, with or without a batch", () => {
    expect(phenoNumbering("clone", phenos(1700), sown())).toEqual(after(0, 1700));
    expect(phenoNumbering("clone", phenos(1700, 2, 1), sown(1))).toEqual(after(1, 2, 1700));
  });

  it("goes after every number on a seed strain or one with no origin, since a clone there can be from an old hunt", () => {
    expect(phenoNumbering("seed", phenos(3, 7), sown())).toEqual(after(7));
    expect(phenoNumbering(null, phenos(3, 7), sown(3))).toEqual(after(7));
    expect(phenoNumbering("seed", [], sown())).toEqual(after(0));
  });
});

describe("cuts marked on a seed strain (T216)", () => {
  it("don't move its pops, and their numbers are skipped", () => {
    const numbering = phenoNumbering("seed", [...phenos(1, 10), ...cuts(1700, 12)], sown(1, 10));
    expect(numbering).toEqual(after(10, 12, 1700));
    expect(popNumbers(numbering, 3)).toEqual([11, 13, 14]);
  });

  it("count as from seed once a sown batch is on them", () => {
    expect(phenoNumbering("seed", [...phenos(1), ...cuts(1700)], sown(1700))).toEqual(after(1700));
    expect(phenoNumbering("clone", cuts(1700), sown(1700))).toEqual(after(1700));
  });
});

describe("popNumbers", () => {
  it("goes on after the last number from seed", () => {
    expect(popNumbers(after(0), 10)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(popNumbers(after(12), 3)).toEqual([13, 14, 15]);
    expect(popNumbers(after(0, 1700), 3)).toEqual([1, 2, 3]);
  });

  it("skips a number the strain has", () => {
    expect(popNumbers(after(0, 2), 3)).toEqual([1, 3, 4]);
    expect(popNumbers(after(4), 1)).toEqual([5]);
    expect(popNumbers(after(0, 1, 2, 3), 1)).toEqual([4]);
  });

  it("refuses a wrong count", () => {
    expect(popNumbers(after(12), 0)).toBeTypeOf("string");
    expect(popNumbers(after(12), 1.5)).toBeTypeOf("string");
    expect(popNumbers(after(12), 101)).toBeTypeOf("string");
  });

  it("stops at the highest pheno number there can be, counting only free ones", () => {
    expect(popNumbers(after(9998), 1)).toEqual([9999]);
    expect(popNumbers(after(9998), 2)).toBe(
      "Pops go on after this strain's last pheno from seed, #9998, and numbers go up to #9999, so there's room for 1 more.",
    );
    expect(popNumbers(after(9996, 9998), 3)).toMatch(/room for 2 more/);
    expect(nextPhenoNumber(after(9999))).toBeUndefined();
    expect(nextPhenoNumber(after(0, 1))).toBe(2);
  });
});

describe("exampleRange", () => {
  it("suggests a range with no taken number in it", () => {
    expect(exampleRange(after(12))).toBe("13 to 22");
    expect(exampleRange(after(0, 2))).toBe("3 to 11");
    expect(exampleRange(after(0, 1700))).toBe("1 to 10");
    expect(exampleRange(after(9999))).toBe("13 to 22");
  });
});

describe("numberList", () => {
  it.each([
    [[4], "#4"],
    [[1, 2, 3, 4], "#1 to #4"],
    [[11, 12], "#11 and #12"],
    [[13, 3, 7], "#3, #7 and #13"],
    [[1, 2, 3, 7], "#1 to #3 and #7"],
    [[1, 2, 5, 6], "#1, #2, #5 and #6"],
  ])("%j is %s", (numbers, text) => expect(numberList(numbers)).toBe(text));
});

describe("what the form says", () => {
  it("before saving", () => {
    expect(popPreview([13, 14], after(12))).toBe("Makes phenos #13 and #14, each with a batch of 1 plant.");
    expect(popPreview([3], after(2, 1700))).toBe("Makes pheno #3, with a batch of 1 plant.");
    expect(popPreview([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], after(0))).toBe(
      "Makes phenos #1 to #10, each with a batch of 1 plant.",
    );
  });

  it("which numbers it skips", () => {
    expect(popPreview([1, 3, 4], after(0, 2, 1700))).toBe(
      "Makes phenos #1, #3 and #4, each with a batch of 1 plant. #2 is already taken.",
    );
  });

  it("after saving", () => {
    expect(popAdded([13])).toBe("Added pheno #13.");
    expect(popAdded([21, 22, 23])).toBe("Added phenos #21 to #23.");
  });
});

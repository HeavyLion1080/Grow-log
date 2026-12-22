import { describe, expect, it } from "vitest";
import { numberList, popAdded, popNumbers, popPreview } from "./pop-numbers";

describe("popNumbers", () => {
  it("goes on after the highest number, also when those phenos have no batch (T92)", () => {
    expect(popNumbers(0, 10)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(popNumbers(12, 3)).toEqual([13, 14, 15]);
    expect(popNumbers(20, 3)).toEqual([21, 22, 23]);
  });

  it("refuses a wrong count", () => {
    expect(popNumbers(12, 0)).toBeTypeOf("string");
    expect(popNumbers(12, 1.5)).toBeTypeOf("string");
    expect(popNumbers(12, 101)).toBeTypeOf("string");
  });

  it("stops at the highest pheno number there can be", () => {
    expect(popNumbers(9998, 1)).toEqual([9999]);
    expect(popNumbers(9998, 2)).toBe(
      "Pops go on after this strain's highest pheno, #9998, and numbers go up to #9999, so there's room for 1 more.",
    );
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
    expect(popPreview([13, 14])).toBe("Makes phenos #13 and #14, each with a batch of 1 plant.");
    expect(popPreview([3])).toBe("Makes pheno #3, with a batch of 1 plant.");
    expect(popPreview([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toBe(
      "Makes phenos #1 to #10, each with a batch of 1 plant.",
    );
  });

  it("after saving", () => {
    expect(popAdded([13])).toBe("Added pheno #13.");
    expect(popAdded([21, 22, 23])).toBe("Added phenos #21 to #23.");
  });
});

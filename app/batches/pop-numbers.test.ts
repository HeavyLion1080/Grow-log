import { describe, expect, it } from "vitest";
import { numberList, popAdded, popNumbers, popPreview, type PopPheno } from "./pop-numbers";

const phenos = (count: number, empty: number[] = []): PopPheno[] =>
  Array.from({ length: count }, (_, i) => ({ number: i + 1, isEmpty: empty.includes(i + 1) }));
const twelveEmpty = phenos(12, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

describe("popNumbers", () => {
  it("uses the empty phenos first, then makes new ones (the Done when case)", () => {
    expect(popNumbers(twelveEmpty, 10, true)).toEqual({ reused: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], made: [] });
    const after = twelveEmpty.map((p) => ({ ...p, isEmpty: p.number > 10 }));
    expect(popNumbers(after, 5, true)).toEqual({ reused: [11, 12], made: [13, 14, 15] });
  });

  it("takes the lowest empty ones, with gaps in between", () => {
    expect(popNumbers(phenos(9, [7, 3, 9]), 2, true)).toEqual({ reused: [3, 7], made: [] });
  });

  it("makes new ones only when unticked, or when nothing is empty", () => {
    expect(popNumbers(phenos(4, [2]), 2, false)).toEqual({ reused: [], made: [5, 6] });
    expect(popNumbers(phenos(4), 2, true)).toEqual({ reused: [], made: [5, 6] });
    expect(popNumbers([], 1, true)).toEqual({ reused: [], made: [1] });
  });

  it("goes on after the highest number, never into a gap", () => {
    expect(popNumbers([{ number: 1, isEmpty: false }, { number: 5, isEmpty: false }], 1, true)).toEqual({
      reused: [],
      made: [6],
    });
  });

  it("refuses a wrong count", () => {
    expect(popNumbers(twelveEmpty, 0, true)).toBeTypeOf("string");
    expect(popNumbers(twelveEmpty, 1.5, true)).toBeTypeOf("string");
    expect(popNumbers(twelveEmpty, 101, true)).toBeTypeOf("string");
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
    expect(popPreview({ reused: [], made: [13, 14] })).toBe("Makes phenos #13 and #14, each with a batch of 1 plant.");
    expect(popPreview({ reused: [], made: [3] })).toBe("Makes pheno #3, with a batch of 1 plant.");
    expect(popPreview({ reused: [11, 12], made: [13, 14, 15] })).toBe(
      "Uses #11 and #12, which have no batch yet, and makes #13 to #15, each with a batch of 1 plant.",
    );
  });

  it("after saving", () => {
    expect(popAdded({ reused: [], made: [13] })).toBe("Added pheno #13.");
    expect(popAdded({ reused: [1, 2, 3], made: [] })).toBe("Used #1 to #3, which had no batch yet.");
    expect(popAdded({ reused: [3], made: [9, 10] })).toBe("Used #3, which had no batch yet, and added phenos #9 and #10.");
  });
});

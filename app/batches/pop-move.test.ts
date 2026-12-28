import { describe, expect, it } from "vitest";
import { movedNumbers, moveQuestion, numberChange } from "./pop-move";

describe("movedNumbers", () => {
  it("keeps the numbers on the tags if the new strain has room for all of them", () => {
    expect(movedNumbers([12, 11], { lastSeed: 0, taken: [] })).toEqual([{ from: 11, to: 11 }, { from: 12, to: 12 }]);
    expect(movedNumbers([11, 12], { lastSeed: 10, taken: [1700] })).toEqual([{ from: 11, to: 11 }, { from: 12, to: 12 }]);
  });
  it("goes on after the last from seed otherwise, skipping what's taken", () => {
    expect(movedNumbers([3, 5, 4], { lastSeed: 3, taken: [5] })).toEqual([{ from: 3, to: 4 }, { from: 4, to: 6 }, { from: 5, to: 7 }]);
    // Free, but before its last one from seed, so it could be a tossed plant's.
    expect(movedNumbers([2], { lastSeed: 9, taken: [] })).toEqual([{ from: 2, to: 10 }]);
    expect(movedNumbers([1700, 1701], { lastSeed: 0, taken: [1700] })).toEqual([{ from: 1700, to: 1 }, { from: 1701, to: 2 }]);
  });
  it("says when there's no room", () => {
    expect(movedNumbers([1, 2], { lastSeed: 9998, taken: [] })).toContain("room for 1 more");
  });
});

it("says what changes, with every number if they're new", () => {
  const same = moveQuestion({ to: "Gelato", numbers: [{ from: 1, to: 1 }, { from: 2, to: 2 }], batchCount: 3, archivedCount: 1, nextOnOld: 1, left: [] });
  expect(same).toBe("2 phenos and their 3 batches change to Gelato, clones and split batches too (1 archived). They keep their numbers, #1 and #2. The old strain's next pop then starts at #1.");
  const numbers = [{ from: 1, to: 4 }, { from: 2, to: 6 }];
  expect(numberChange(numbers[0])).toBe("#1 → #4");
  const changed = moveQuestion({ to: "Gelato", numbers, batchCount: 2, archivedCount: 0, nextOnOld: undefined, left: ["Runtz #3 (a)"] });
  expect(changed).toContain("Change the tags too: #1 → #4, #2 → #6.");
  expect(changed).toContain("Runtz #3 (a) was changed to another pheno before, so it stays as it is, and so do clones still on the old number.");
  expect(changed).not.toContain("next pop");
});

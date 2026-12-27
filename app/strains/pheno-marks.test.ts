import { describe, expect, it } from "vitest";
import { cutWarning, markDiff, readMarkChanges, sownCutError } from "./pheno-marks";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const C = "00000000-0000-4000-8000-00000000000c";

describe("readMarkChanges", () => {
  it("takes marked and unmarked phenos", () => {
    expect(readMarkChanges([A], [B])).toEqual({ mark: [A], unmark: [B] });
  });

  it("takes none, since only the other kind of tick may have changed", () => {
    expect(readMarkChanges([], [])).toEqual({ mark: [], unmark: [] });
  });

  it("refuses an id that isn't a UUID", () => {
    expect(readMarkChanges(["1"], [])).toBe("Unknown pheno.");
  });

  it("refuses a pheno that is both marked and unmarked", () => {
    expect(readMarkChanges([A], [A])).toBe("Each pheno can only be changed once.");
  });

  it("refuses the same pheno in other capitals", () => {
    expect(readMarkChanges([A], [A.toUpperCase()])).toBe("Each pheno can only be changed once.");
  });

  it("refuses a pheno sent twice", () => {
    expect(readMarkChanges([A, A], [])).toBe("Each pheno can only be changed once.");
  });
});

describe("markDiff", () => {
  const opened = [
    { id: A, isTicked: false },
    { id: B, isTicked: true },
    { id: C, isTicked: true },
  ];

  it("sends only the boxes that changed", () => {
    expect(markDiff(opened, new Set([A, C]))).toEqual({ mark: [A], unmark: [B] });
  });

  it("sends nothing when no box changed", () => {
    expect(markDiff(opened, new Set([B, C]))).toEqual({ mark: [], unmark: [] });
  });
});

describe("marking outside cuts (T216)", () => {
  it("asks only if pops would go back to lower numbers", () => {
    expect(cutWarning([7], 8, 4)).toBe(
      "The next seed pop would start at #4 instead of #8. Only do this if #7 didn't come from your own seeds, also not from a hunt before this app, or a tossed plant's number could be used again. Save anyway?",
    );
    expect(cutWarning([9999], undefined, 11)).toMatch(/^The next seed pop would start at #11\. /);
    expect(cutWarning([3], 8, 8)).toBeUndefined();
    expect(cutWarning([], 8, 4)).toBeUndefined();
  });

  it("names the ones that were sown here", () => {
    expect(sownCutError([1, 3])).toBe("#1 and #3 were sown here, so they came from seed. Nothing was saved.");
  });
});

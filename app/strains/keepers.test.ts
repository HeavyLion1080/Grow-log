import { describe, expect, it } from "vitest";
import { keeperDiff, readKeeperChanges } from "./keepers";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const C = "00000000-0000-4000-8000-00000000000c";

describe("readKeeperChanges", () => {
  it("takes marked and unmarked phenos", () => {
    expect(readKeeperChanges([A], [B])).toEqual({ mark: [A], unmark: [B] });
  });

  it("refuses when nothing changed", () => {
    expect(readKeeperChanges([], [])).toBe("Nothing was changed.");
  });

  it("refuses an id that isn't a UUID", () => {
    expect(readKeeperChanges(["1"], [])).toBe("Unknown pheno.");
  });

  it("refuses a pheno that is both marked and unmarked", () => {
    expect(readKeeperChanges([A], [A])).toBe("Each pheno can only be changed once.");
  });

  it("refuses the same pheno in other capitals", () => {
    expect(readKeeperChanges([A], [A.toUpperCase()])).toBe("Each pheno can only be changed once.");
  });

  it("refuses a pheno sent twice", () => {
    expect(readKeeperChanges([A, A], [])).toBe("Each pheno can only be changed once.");
  });
});

describe("keeperDiff", () => {
  const opened = [
    { id: A, isKeeper: false },
    { id: B, isKeeper: true },
    { id: C, isKeeper: true },
  ];

  it("sends only the boxes that changed", () => {
    expect(keeperDiff(opened, new Set([A, C]))).toEqual({ mark: [A], unmark: [B] });
  });

  it("sends nothing when no box changed", () => {
    expect(keeperDiff(opened, new Set([B, C]))).toEqual({ mark: [], unmark: [] });
  });
});

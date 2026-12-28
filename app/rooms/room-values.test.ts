import { describe, expect, it } from "vitest";
import { nextTableName, tableValues } from "./room-values";

describe("nextTableName", () => {
  it("counts on from the tables a room has", () => {
    expect(nextTableName([])).toBe("Table 1");
    expect(nextTableName(["Table 1", "Shelf"])).toBe("Table 3");
  });

  it("skips a name that's taken, ignoring capitals", () => {
    // Table 1 of 2 was removed.
    expect(nextTableName(["Table 2"])).toBe("Table 3");
    expect(nextTableName(["table 2"])).toBe("Table 3");
  });
});

describe("tableValues", () => {
  it("doesn't care about the order of the labels", () => {
    const [a, b] = ["A1", "B1"].map((spot) => ({ spot, label: spot, isHidden: false }));
    expect(tableValues({ name: "T", zones: [b, a] })).toBe(tableValues({ name: "T", zones: [a, b] }));
    // Another label or a hidden zone is a change.
    expect(tableValues({ name: "T", zones: [{ ...a, label: "T-1" }, b] })).not.toBe(tableValues({ name: "T", zones: [a, b] }));
    expect(tableValues({ name: "T", zones: [a, { ...b, isHidden: true }] })).not.toBe(tableValues({ name: "T", zones: [a, b] }));
  });
});

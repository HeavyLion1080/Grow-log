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
    expect(tableValues({ name: "T", labels: ["B1", "A1"] })).toBe(
      tableValues({ name: "T", labels: ["A1", "B1"] }),
    );
  });
});

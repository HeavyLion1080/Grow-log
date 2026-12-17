import { describe, expect, it } from "vitest";
import { addedLabels, gridOf, readBiggerGrid, readGrid, zoneLabels } from "./zone-labels";

describe("zoneLabels", () => {
  it("labels a 4x8 table with 2x2 ft zones", () => {
    expect(zoneLabels({ rows: 2, columns: 4 })).toEqual([
      ["A1", "A2", "A3", "A4"],
      ["B1", "B2", "B3", "B4"],
    ]);
  });

  it("gives one zone for 1 by 1", () => {
    expect(zoneLabels({ rows: 1, columns: 1 })).toEqual([["A1"]]);
  });

  it("ends at Z", () => {
    expect(zoneLabels({ rows: 26, columns: 1 }).at(-1)).toEqual(["Z1"]);
  });
});

describe("readGrid", () => {
  it("takes up to 26 rows and 200 zones", () => {
    expect(readGrid("26", "7").grid).toEqual({ rows: 26, columns: 7 });
    expect(readGrid("1", "200").grid).toEqual({ rows: 1, columns: 200 });
  });

  it("refuses too many rows or zones", () => {
    expect(readGrid("27", "1").error).toMatch("26 rows");
    expect(readGrid("26", "8").error).toMatch("200 zones");
  });

  it.each(["", "0", "-1", "1.5", "1e1", "two"])("refuses %j", (typed) => {
    expect(readGrid(typed, "4").error).toMatch("1 or more");
    expect(readGrid("2", typed).error).toMatch("1 or more");
  });
});

describe("gridOf", () => {
  it("finds the rows and columns of a full grid, in any order", () => {
    expect(gridOf(["B2", "A1", "A2", "B1", "A3", "B3"])).toEqual({ rows: 2, columns: 3 });
  });

  it("knows a single zone", () => {
    expect(gridOf(["A1"])).toEqual({ rows: 1, columns: 1 });
  });

  it("knows A10 is column 10", () => {
    const labels = zoneLabels({ rows: 1, columns: 12 }).flat();
    expect(gridOf(labels)).toEqual({ rows: 1, columns: 12 });
  });

  it("gives nothing for hand-typed labels from before T13", () => {
    expect(gridOf(["1", "2", "3"])).toBeUndefined();
    expect(gridOf(["Front left", "A1"])).toBeUndefined();
    expect(gridOf(["A01"])).toBeUndefined();
  });

  it("gives nothing for a grid with a gap", () => {
    expect(gridOf(["A1", "A2", "B1"])).toBeUndefined();
    expect(gridOf(["A2"])).toBeUndefined();
  });

  it("gives nothing for a table without zones", () => {
    expect(gridOf([])).toBeUndefined();
  });
});

describe("readBiggerGrid", () => {
  const current = { rows: 2, columns: 4 };

  it("takes more rows, more columns or the same grid", () => {
    expect(readBiggerGrid("3", "4", current).grid).toEqual({ rows: 3, columns: 4 });
    expect(readBiggerGrid("2", "6", current).grid).toEqual({ rows: 2, columns: 6 });
    expect(readBiggerGrid("2", "4", current).grid).toEqual(current);
  });

  it("refuses fewer rows or columns", () => {
    expect(readBiggerGrid("1", "4", current).error).toMatch(/can't get fewer/);
    expect(readBiggerGrid("3", "3", current).error).toMatch(/2 rows and 4 columns/);
  });

  it("still keeps the limits", () => {
    expect(readBiggerGrid("27", "4", current).error).toMatch(/26 rows/);
    expect(readBiggerGrid("20", "20", current).error).toMatch(/200 zones/);
  });
});

describe("addedLabels", () => {
  it("adds a row", () => {
    expect(addedLabels({ rows: 3, columns: 2 }, { rows: 2, columns: 2 })).toEqual(["C1", "C2"]);
  });

  it("adds columns to every row", () => {
    expect(addedLabels({ rows: 2, columns: 3 }, { rows: 2, columns: 2 })).toEqual(["A3", "B3"]);
  });

  it("adds both, with the new corner once", () => {
    expect(addedLabels({ rows: 2, columns: 2 }, { rows: 1, columns: 1 })).toEqual([
      "A2",
      "B1",
      "B2",
    ]);
  });

  it("adds nothing for the same grid", () => {
    expect(addedLabels({ rows: 2, columns: 4 }, { rows: 2, columns: 4 })).toEqual([]);
  });
});

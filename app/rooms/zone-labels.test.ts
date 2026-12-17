import { describe, expect, it } from "vitest";
import { readGrid, zoneLabels } from "./zone-labels";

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

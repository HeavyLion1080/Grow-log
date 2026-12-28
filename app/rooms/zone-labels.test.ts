import { describe, expect, it } from "vitest";
import { countUp, gridOf, labelClash, readGrid, resizeZones, zoneLabels } from "./zone-labels";

it("counts up the labels from the first one (T264)", () => {
  expect(countUp("T-001", 40)).toEqual(Array.from({ length: 40 }, (_, i) => `T-${String(i + 1).padStart(3, "0")}`));
  expect(countUp(" 98 ", 3)).toEqual(["98", "99", "100"]);
  expect(countUp("Row 2 spot 9", 2)).toEqual(["Row 2 spot 9", "Row 2 spot 10"]);
  expect(countUp("12345678901234567890", 2)?.[1]).toBe("12345678901234567891");
  expect(countUp("Back left", 3)).toBeUndefined();
  expect(countUp("", 3)).toBeUndefined();
  // The tenth would be longer than a label can be.
  expect(countUp("A long bench label 9", 2)).toBeUndefined();
});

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
  it("finds the rows and columns of a labeled table", () => {
    expect(gridOf(zoneLabels({ rows: 2, columns: 4 }).flat())).toEqual({ rows: 2, columns: 4 });
    expect(gridOf(["A1"])).toEqual({ rows: 1, columns: 1 });
  });

  it("doesn't care about order", () => {
    expect(gridOf(["B2", "A1", "B1", "A2"])).toEqual({ rows: 2, columns: 2 });
  });

  it("gives nothing for labels that aren't a full grid", () => {
    expect(gridOf([])).toBeUndefined();
    expect(gridOf(["A1", "A2", "B1"])).toBeUndefined();
    expect(gridOf(["A1", "C1"])).toBeUndefined();
    expect(gridOf(["Front", "Back"])).toBeUndefined();
    expect(gridOf(["A1", "A01"])).toBeUndefined();
  });
});

describe("resizeZones", () => {
  const twoByFour = zoneLabels({ rows: 2, columns: 4 }).flat();

  it("adds the missing labels when the table grows", () => {
    expect(resizeZones(twoByFour, { rows: 3, columns: 4 })).toEqual({
      add: ["C1", "C2", "C3", "C4"],
      cut: [],
    });
  });

  it("cuts the zones outside a smaller grid, A2 before A10", () => {
    const wide = zoneLabels({ rows: 1, columns: 10 }).flat();
    expect(resizeZones(wide, { rows: 1, columns: 1 }).cut).toEqual(wide.slice(1));
  });

  it("swaps rows and columns", () => {
    const fourByTwo = zoneLabels({ rows: 4, columns: 2 }).flat();
    expect(resizeZones(fourByTwo, { rows: 2, columns: 4 })).toEqual({
      add: ["A3", "A4", "B3", "B4"],
      cut: ["C1", "C2", "D1", "D2"],
    });
  });

  it("changes nothing for the same grid", () => {
    expect(resizeZones(twoByFour, { rows: 2, columns: 4 })).toEqual({ add: [], cut: [] });
  });
});

describe("labelClash", () => {
  const zone = (spot: string, label = spot, more = {}) => ({ spot, label, isHidden: false, isNew: false, ...more });
  it("refuses a new label another zone shows, ignoring capitals", () => {
    expect(labelClash([zone("A1", "b1", { isNew: true }), zone("B1")])).toContain('"b1"');
    expect(labelClash([zone("A1", "A2", { isNew: true }), zone("A2", "A1", { isNew: true })])).toBeUndefined();
  });
  it("says when a hidden zone has it", () => {
    expect(labelClash([zone("A1", "Top", { isNew: true }), zone("C1", "Top", { isHidden: true })])).toContain("C1, a hidden zone");
  });
  it("leaves two that were alike before alone", () => {
    expect(labelClash([zone("Left"), zone("left")])).toBeUndefined();
  });
});

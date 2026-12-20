import { describe, expect, it } from "vitest";
import { duplicateNames, MAX_NEW_TABLES, readTables, steppedName } from "./new-tables";

describe("readTables", () => {
  it("reads one table like before", () => {
    expect(readTables([" Table 1 "], ["2"], ["4"])).toEqual({
      tables: [{ name: "Table 1", grid: { rows: 2, columns: 4 } }],
    });
  });

  it("keeps several tables in page order", () => {
    const result = readTables(["Tent 1", "Tent 2", "Bench"], ["1", "2", "3"], ["1", "2", "5"]);
    expect(result).toEqual({
      tables: [
        { name: "Tent 1", grid: { rows: 1, columns: 1 } },
        { name: "Tent 2", grid: { rows: 2, columns: 2 } },
        { name: "Bench", grid: { rows: 3, columns: 5 } },
      ],
    });
  });

  it("names both tables with the same name, ignoring capitals and spaces", () => {
    const result = readTables(["Tent A", "Tent B", " tent a"], ["1", "1", "1"], ["1", "1", "1"]);
    expect(result.error).toBe(
      'Tables 1 and 3 are both named "Tent A". Give each table its own name.',
    );
  });

  it("says which table has a bad grid or no name", () => {
    expect(readTables(["Tent A", "Tent B"], ["1", "0"], ["1", "2"]).error).toBe(
      'Table 2 ("Tent B"): Rows and columns must be 1 or more.',
    );
    expect(readTables(["Tent A", "  "], ["1", "1"], ["1", "1"]).error).toBe(
      "Table 2 needs a name.",
    );
  });

  it("refuses lists that don't line up, no tables, or too many", () => {
    expect(readTables(["A", "B"], ["1"], ["1", "1"]).error).toMatch(/incomplete/);
    expect(readTables([], [], []).error).toMatch(/at least one table/);
    const many = Array.from({ length: MAX_NEW_TABLES + 1 }, (_, i) => `T${i}`);
    const ones = many.map(() => "1");
    expect(readTables(many, ones, ones).error).toMatch(/up to 20 tables/);
    expect("tables" in readTables(many.slice(1), ones.slice(1), ones.slice(1))).toBe(true);
  });
});

describe("duplicateNames", () => {
  it("lists every position of a repeated name and skips empty ones", () => {
    expect(duplicateNames(["A", "b", "a ", "", " ", "A"])).toEqual([
      { name: "A", positions: [0, 2, 5] },
    ]);
  });
});

describe("steppedName", () => {
  it("counts on from the last name's number", () => {
    expect(steppedName(["Tent 1"])).toBe("Tent 2");
    expect(steppedName(["Rack 1 Shelf 3 "])).toBe("Rack 1 Shelf 4");
    expect(steppedName(["Bench 09"])).toBe("Bench 10");
    expect(steppedName(["Tray 01"])).toBe("Tray 02");
  });

  it("steps a single letter at the end", () => {
    expect(steppedName(["Bench A"])).toBe("Bench B");
    expect(steppedName(["Row c"])).toBe("Row d");
  });

  it("skips names already taken, ignoring capitals", () => {
    expect(steppedName(["tent 2", "Tent 1"])).toBe("Tent 3");
    expect(steppedName(["Bench b", "Bench A"])).toBe("Bench C");
  });

  it("falls back to the next free Table N", () => {
    expect(steppedName(["Big tent"])).toBe("Table 2");
    expect(steppedName(["Bench Z"])).toBe("Table 2");
    expect(steppedName([])).toBe("Table 1");
  });
});

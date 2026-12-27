import { describe, expect, it } from "vitest";
import {
  byAddedOrder,
  duplicateNames,
  MAX_NEW_TABLES,
  readTables,
  roomClash,
  copiedGrid,
  newTablesSummary,
  readTableCount,
  steppedName,
  steppedNames,
} from "./new-tables";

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
    expect(readTables(many, ones, ones).error).toBe(
      "Up to 20 tables can be added at once. Add more after saving.",
    );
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

describe("steppedName on an existing room", () => {
  it("steps on from the room's last table, then from the ones typed", () => {
    expect(steppedName(["Tent 1", "Tent 2", "Tent 3", "Tent 4"])).toBe("Tent 5");
    expect(steppedName(["Tent 1", "Tent 4", "Tent 5"])).toBe("Tent 6");
    expect(steppedName(["Bench 9", "bench 10", "Bench 9"])).toBe("Bench 11");
  });
});

describe("roomClash", () => {
  it("passes names the room doesn't have", () => {
    expect(roomClash(["Tent 5", "Tent 6"], ["Tent 1", "Tent 2"])).toBeUndefined();
    expect(roomClash(["Tent 1"], [])).toBeUndefined();
  });

  it("names a clash, ignoring capitals and spaces at the ends", () => {
    expect(roomClash(["Tent 5", " tent 2 "], ["Tent 1", "Tent 2"])).toBe(
      'This room already has a table named "tent 2" (new table 2). Give each new table its own name. Nothing was saved.',
    );
  });

  it("lists every clash in one message", () => {
    expect(roomClash(["A", "B", "C", "D"], ["a", "c", "d"])).toBe(
      'This room already has tables named "A" (new table 1), "C" (new table 3) and "D" (new table 4). Give each new table its own name. Nothing was saved.',
    );
  });

  it("doesn't treat spaces inside a name as the same, like the database", () => {
    expect(roomClash(["Tent2"], ["Tent 2"])).toBeUndefined();
  });
});

describe("byAddedOrder", () => {
  const at = (ms: number) => new Date(Date.UTC(2026, 11, 20, 12, 0, 0, ms));

  it("keeps the order tables were added in", () => {
    const tables = [
      { name: "B", createdAt: at(5) },
      { name: "A", createdAt: at(9) },
    ];
    expect([...tables].sort(byAddedOrder).map((t) => t.name)).toEqual(["B", "A"]);
  });

  it("orders rooms saved at the same time by name, Room 2 before Room 10 (T219)", () => {
    const rooms = ["Room 10", "Room 2"].map((name) => ({ name, createdAt: at(0) }));
    expect(rooms.sort(byAddedOrder).map((r) => r.name)).toEqual(["Room 2", "Room 10"]);
  });

  it("orders tables saved at the same time by name, Bench 2 before Bench 10", () => {
    const tables = ["Bench 10", "bench 2", "Bench 1"].map((name) => ({ name, createdAt: at(0) }));
    expect(tables.sort(byAddedOrder).map((t) => t.name)).toEqual(["Bench 1", "bench 2", "Bench 10"]);
  });
});

describe("steppedNames", () => {
  it("names six more benches after Bench 4", () => {
    expect(steppedNames(["Bench 1", "Bench 2", "Bench 3", "Bench 4"], 6)).toEqual([
      "Bench 5",
      "Bench 6",
      "Bench 7",
      "Bench 8",
      "Bench 9",
      "Bench 10",
    ]);
  });

  it("skips a name the room already has", () => {
    expect(steppedNames(["Bench 6", "Bench 4"], 3)).toEqual(["Bench 5", "Bench 7", "Bench 8"]);
  });

  it("starts a new room at Table 1", () => {
    expect(steppedNames([], 3)).toEqual(["Table 1", "Table 2", "Table 3"]);
  });
});

describe("readTableCount", () => {
  it("reads a whole number, ignoring spaces at the ends", () => {
    expect(readTableCount(" 6 ")).toEqual({ count: 6 });
  });

  it("changes nothing while the box is empty", () => {
    expect(readTableCount("  ")).toEqual({});
  });

  it("refuses 0, decimals, negatives and other text", () => {
    for (const raw of ["0", "2.5", "-3", "1e1", "six"]) {
      expect(readTableCount(raw).error).toBe(`Type a whole number from 1 to ${MAX_NEW_TABLES}.`);
    }
  });

  it("stops at the most one save takes, and says so", () => {
    expect(readTableCount("60")).toEqual({
      count: MAX_NEW_TABLES,
      note: `${MAX_NEW_TABLES} tables is the most one save takes. Add the rest after saving.`,
    });
  });
});

describe("copiedGrid", () => {
  it("copies the table above", () => {
    expect(copiedGrid("2", "4")).toEqual({ rows: "2", columns: "4" });
  });

  it("falls back when the table above has wrong rows or columns", () => {
    expect(copiedGrid("0", "4", { rows: "1", columns: "1" })).toEqual({ rows: "1", columns: "1" });
    expect(copiedGrid("", "4")).toBeUndefined();
  });
});

describe("newTablesSummary", () => {
  it("names the first and last table and adds up the zones", () => {
    const names = ["Bench 5", "Bench 6", "Bench 7", "Bench 8", "Bench 9", "Bench 10"];
    const twos = names.map(() => "2");
    const fours = names.map(() => "4");
    expect(newTablesSummary(names, twos, fours)).toBe("Adds Bench 5 to Bench 10: 6 tables, 48 zones.");
  });

  it("says nothing for one table, a missing name or a wrong grid", () => {
    expect(newTablesSummary(["Tent 1"], ["2"], ["2"])).toBeUndefined();
    expect(newTablesSummary(["Tent 1", " "], ["2", "2"], ["2", "2"])).toBeUndefined();
    expect(newTablesSummary(["Tent 1", "Tent 2"], ["2", "0"], ["2", "2"])).toBeUndefined();
  });
});

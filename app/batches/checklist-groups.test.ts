import { describe, expect, it } from "vitest";
import type { RoomOption } from "./batch-form";
import { groupItems, tableStartsOpen, tickState, zonesStartOpen } from "./checklist-groups";

const rooms: RoomOption[] = [
  {
    id: "r1",
    name: "Flower 1",
    tables: [
      { id: "t1", name: "Bench 1", zones: [{ id: "a2", label: "A2" }, { id: "a10", label: "A10" }] },
      { id: "t2", name: "Bench 2", zones: [{ id: "b1", label: "A1" }] },
    ],
  },
  { id: "r2", name: "Flower 2", tables: [{ id: "t3", name: "Bench 1", zones: [{ id: "c1", label: "A1" }] }] },
];
const item = (value: string, zoneId?: string) => ({ value, zoneId });

describe("groupItems", () => {
  it("puts every batch in exactly one group, in the order of the zones", () => {
    const items = [item("1", "c1"), item("2", "a10"), item("3"), item("4", "a2"), item("5", "gone")];
    const groups = groupItems(items, rooms);
    expect(groups.map((r) => r.name)).toEqual(["Flower 1", "Flower 2", ""]);
    expect(groups[0].tables[0].zones.map((z) => z.label)).toEqual(["A2", "A10"]);
    expect(groups[2].tables[0]).toMatchObject({ name: "No zone yet", items: [{ value: "3" }, { value: "5" }] });
    const all = groups.flatMap((r) => r.tables.flatMap((t) => t.zones.flatMap((z) => z.items)));
    expect(all.map((i) => i.value).sort()).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("leaves out empty tables and keeps tables with the same name in two rooms apart", () => {
    const groups = groupItems([item("1", "a2"), item("2", "c1")], rooms);
    expect(groups.map((r) => r.tables.map((t) => t.id))).toEqual([["t1"], ["t3"]]);
  });
});

describe("what starts open", () => {
  it("opens a table only when it's the only one listed", () => {
    expect(tableStartsOpen(groupItems([item("1", "a2"), item("2", "a10")], rooms))).toBe(true);
    expect(tableStartsOpen(groupItems([item("1", "a2"), item("2", "b1")], rooms))).toBe(false);
  });

  it("opens zones when the table has only a few batches", () => {
    const table = (n: number) =>
      groupItems(Array.from({ length: n }, (_, i) => item(String(i), i % 2 ? "a2" : "a10")), rooms)[0].tables[0];
    expect(zonesStartOpen(table(8))).toBe(true);
    expect(zonesStartOpen(table(9))).toBe(false);
  });
});

describe("tickState", () => {
  const items = [
    { value: "1", isMother: true, plantCount: 1 },
    { value: "2", plantCount: 12 },
    { value: "3", isLeftOut: true, plantCount: 4 },
  ];

  it("ticks all but the left out ones", () => {
    expect(tickState(items, new Set())).toEqual({
      tickedCount: 0,
      plantCount: 17,
      motherCount: 1,
      leftOutCount: 1,
      isAllTicked: false,
      values: ["1", "2"],
    });
  });

  it("counts no plants where the rows don't have them", () => {
    expect(tickState([{ value: "1" }], new Set()).plantCount).toBeUndefined();
  });

  it("counts the ones ticked by hand, and unticks them too", () => {
    expect(tickState(items, new Set(["1", "2", "3", "elsewhere"]))).toMatchObject({
      tickedCount: 3,
      isAllTicked: true,
      values: ["1", "2", "3"],
    });
  });

  it("has nothing to tick when all are left out, until one is ticked by hand", () => {
    const dried = [{ value: "3", isLeftOut: true }];
    expect(tickState(dried, new Set())).toMatchObject({ isAllTicked: false, values: [] });
    expect(tickState(dried, new Set(["3"]))).toMatchObject({ isAllTicked: true, values: ["3"] });
  });
});

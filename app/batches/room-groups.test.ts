import { describe, expect, test } from "vitest";
import type { Stage } from "./batch-status";
import { roomGroups } from "./room-groups";
import { stageGroups } from "./stage-groups";

const batch = (id: string, stage: Stage | undefined, zoneId: string | null, day = 1, more = {}) => ({
  id,
  stage,
  zoneId,
  stageStartedAt: stage && new Date(Date.UTC(2026, 10, day, 12)),
  isMother: false,
  isKeeper: false,
  seedPopId: null as string | null,
  isSplitUndone: false,
  splitInto: undefined as unknown[] | undefined,
  plantCount: 2,
  ...more,
});

const zones = (...labels: string[]) => labels.map((label) => ({ id: label, label }));
const rooms = [
  {
    id: "veg",
    name: "Veg room",
    tables: [
      { id: "t1", name: "Bench 1", zones: zones("A1", "A2", "A10") },
      { id: "t2", name: "Bench 2", zones: zones("B1") },
    ],
  },
  { id: "flower", name: "Flower room", tables: [{ id: "t3", name: "Table", zones: zones("F1") }] },
  { id: "empty", name: "Empty room", tables: [{ id: "t4", name: "Rack", zones: zones("E1") }] },
];

/** Each room's name, then each table's name and its batch ids. */
const layout = (result: ReturnType<typeof roomGroups<ReturnType<typeof batch>>>) =>
  result.rooms.map((r) => [r.name, ...r.tables.map((t) => [t.name, ...t.batches.map((b) => b.id)])]);

describe("roomGroups (T46)", () => {
  test("goes by the Rooms page's order of rooms, tables and zones, A2 before A10", () => {
    const result = roomGroups(
      [
        batch("f", "Flower", "F1"),
        batch("a10", "Veg", "A10"),
        batch("b1", "Veg", "B1"),
        batch("a2", "Veg", "A2"),
        batch("a1", "Veg", "A1"),
      ],
      rooms,
    );
    expect(layout(result)).toEqual([
      ["Veg room", ["Bench 1", "a1", "a2", "a10"], ["Bench 2", "b1"]],
      ["Flower room", ["Table", "f"]],
    ]);
    expect(result.empty).toMatchObject([{ id: "empty", name: "Empty room", hasDried: false }]);
  });

  test("in one zone, grow order first, then most days in the stage", () => {
    const result = roomGroups(
      [
        batch("flower", "Flower", "A1", 20),
        batch("vegNew", "Veg", "A1", 15),
        batch("vegOld", "Veg", "A1", 1),
        batch("seedling", "Seedling", "A1", 25),
      ],
      rooms,
    );
    expect(layout(result)[0]).toEqual([
      "Veg room",
      ["Bench 1", "seedling", "vegOld", "vegNew", "flower"],
      ["Bench 2"],
    ]);
  });

  test("a batch with no move yet, or a zone not on a room, goes under no zone", () => {
    const result = roomGroups(
      [batch("none", "Seedling", null), batch("gone", "Veg", "deleted"), batch("a1", "Veg", "A1")],
      rooms,
    );
    expect(result.noZone.map((b) => b.id)).toEqual(["none", "gone"]);
    expect(layout(result)).toEqual([["Veg room", ["Bench 1", "a1"], ["Bench 2"]]]);
  });

  test("counts the same batches and plants as by stage, given what stageGroups put on Home", () => {
    const all = [
      batch("veg", "Veg", "A1"),
      batch("flower", "Flower", "F1", 1, { plantCount: 5 }),
      batch("none", "Seedling", null),
      batch("dried", "Dried", "A2"),
      batch("archived", "Archived", "A2"),
      batch("split", "Veg", "B1", 1, { splitInto: [{}] }),
      batch("undone", "Veg", "B1", 1, { isSplitUndone: true }),
    ];
    const { groups } = stageGroups(all);
    const onHome = groups.flatMap((g) => g.batches);
    const result = roomGroups(onHome, rooms);
    const ids = [...result.rooms.flatMap((r) => r.tables.flatMap((t) => t.batches)), ...result.noZone];
    expect(ids.map((b) => b.id).sort()).toEqual(["flower", "none", "veg"]);
    const plants = (n: number[]) => n.reduce((a, b) => a + b, 0);
    expect(
      plants(result.rooms.map((r) => r.plantCount)) + plants(result.noZone.map((b) => b.plantCount)),
    ).toBe(plants(groups.map((g) => g.plantCount)));
    expect(result.rooms.map((r) => r.batchCount)).toEqual([1, 1]);
  });
});

describe("empty tables and rooms (T169)", () => {
  test("a room lists its tables with nothing on Home too, in the Rooms page's order", () => {
    const result = roomGroups([batch("a1", "Veg", "A1")], rooms);
    expect(result.rooms[0].tables[1]).toMatchObject({
      name: "Bench 2",
      batches: [],
      hasDried: false,
      zoneCount: 1,
      freeZones: 1,
    });
  });

  test("a table or room with only dried batches isn't called free", () => {
    const result = roomGroups([batch("a1", "Veg", "A1")], rooms, [
      { zoneId: "B1", plantCount: 2 },
      { zoneId: "E1", plantCount: 2 },
    ]);
    expect(result.rooms[0].tables[1]).toMatchObject({ hasDried: true, zoneCount: 1, freeZones: 0 });
    expect(result.empty).toMatchObject([
      { id: "flower", name: "Flower room", hasDried: false },
      { id: "empty", name: "Empty room", hasDried: true },
    ]);
  });
});

describe("empty tables' zones (T175)", () => {
  test("an empty table says how many zones it has", () => {
    const result = roomGroups([batch("b1", "Veg", "B1")], rooms);
    expect(result.rooms[0].tables[0]).toMatchObject({ batches: [], zoneCount: 3, freeZones: 3 });
  });
});

describe("free zones (T176)", () => {
  const bench1 = (result: ReturnType<typeof roomGroups<ReturnType<typeof batch>>>) => {
    const { zoneCount, freeZones } = result.rooms[0].tables[0];
    return { zoneCount, freeZones };
  };

  test("a zone with a batch in it isn't free, and two batches in one zone count once", () => {
    const result = roomGroups([batch("a", "Veg", "A1"), batch("b", "Flower", "A1")], rooms);
    expect(bench1(result)).toEqual({ zoneCount: 3, freeZones: 2 });
  });

  test("a dried batch still uses its zone", () => {
    const result = roomGroups([batch("a", "Veg", "A1")], rooms, [{ zoneId: "A2", plantCount: 1 }]);
    expect(bench1(result)).toEqual({ zoneCount: 3, freeZones: 1 });
  });

  test("a table with every zone used has none free", () => {
    const onHome = ["A1", "A2", "A10"].map((z) => batch(z, "Veg", z));
    expect(bench1(roomGroups(onHome, rooms))).toEqual({ zoneCount: 3, freeZones: 0 });
  });

  test("a batch with no plants left doesn't use its zone", () => {
    const result = roomGroups(
      [batch("a", "Veg", "A1"), batch("b", "Veg", "A2", 1, { plantCount: 0 })],
      rooms,
      [{ zoneId: "A10", plantCount: 0 }],
    );
    expect(bench1(result)).toEqual({ zoneCount: 3, freeZones: 2 });
  });

  test("a batch in no zone, or one not on a room, changes no table's count", () => {
    const result = roomGroups(
      [batch("a", "Veg", "A1"), batch("b", "Veg", null), batch("c", "Veg", "gone")],
      rooms,
    );
    expect(bench1(result)).toEqual({ zoneCount: 3, freeZones: 2 });
    expect(result.rooms[0].tables[1]).toMatchObject({ zoneCount: 1, freeZones: 1 });
  });
});

test("a dried batch with no plants left doesn't mark its table (T176)", () => {
  const result = roomGroups([batch("a1", "Veg", "A1")], rooms, [{ zoneId: "B1", plantCount: 0 }]);
  expect(result.rooms[0].tables[1]).toMatchObject({ hasDried: false, freeZones: 1 });
});

describe("a table's zones (T182b)", () => {
  const big = [
    {
      id: "r",
      name: "Room",
      tables: [{ id: "t", name: "Bench", zones: zones("B2", "A1", "A2", "A3", "A10", "B1", "B3", "C1") }],
    },
  ];
  const lines = (result: ReturnType<typeof roomGroups<ReturnType<typeof batch>>>) =>
    result.rooms[0].tables[0].zones.map((z) =>
      z.kind === "empty"
        ? `${z.firstLabel} to ${z.lastLabel}`
        : `${z.label}${z.hasDried ? " dried" : ""}${z.batches.map((b) => ` ${b.id}`).join("")}`,
    );

  test("every zone in label order, runs of empty ones in a row folded, never across rows", () => {
    const result = roomGroups([batch("x", "Veg", "A1"), batch("y", "Veg", "B3")], big);
    expect(lines(result)).toEqual(["A1 x", "A2 to A10", "B1 to B2", "B3 y", "C1"]);
  });

  test("a zone with only a dried batch breaks a run and says so", () => {
    const result = roomGroups([batch("x", "Veg", "C1")], big, [{ zoneId: "A2", plantCount: 1 }]);
    expect(lines(result).slice(0, 3)).toEqual(["A1", "A2 dried", "A3 to A10"]);
  });

  test("labels typed by hand before T13 are each their own row", () => {
    const old = [{ ...big[0], tables: [{ id: "t", name: "Bench", zones: zones("Left", "Right") }] }];
    const result = roomGroups([batch("x", "Veg", "Left")], old);
    expect(lines(result)).toEqual(["Left x", "Right"]);
  });
});

describe("hidden zones and own labels (T64, T65, T68)", () => {
  const hidden = (label: string) => ({ id: label, label, isHidden: true as const });
  const room = (list: { id: string; label: string; spot?: string; isHidden?: true }[]) => [{ id: "r", name: "Room", tables: [{ id: "t", name: "T", zones: list }] }];

  test("a hidden zone isn't free space, but a batch back in one still shows", () => {
    const list = room([...zones("A1", "A2"), hidden("B1")]);
    const without = roomGroups([batch("x", "Veg", "A1")], list).rooms[0].tables[0];
    expect(without).toMatchObject({ zoneCount: 2, freeZones: 1 });
    const back = roomGroups([batch("x", "Veg", "B1")], list).rooms[0].tables[0];
    expect(back).toMatchObject({ zoneCount: 3, freeZones: 2 });
    expect(roomGroups([batch("x", "Veg", "B1")], list).noZone).toEqual([]);
    expect(roomGroups([], room([hidden("B1")])).empty).toMatchObject([]);
  });

  test("zones keep the grid's order and rows whatever they're called", () => {
    const own = room([{ id: "1", label: "Z", spot: "A1" }, { id: "2", label: "Y", spot: "A2" }, { id: "3", label: "C", spot: "B1" }, { id: "4", label: "B2" }]);
    expect(roomGroups([batch("x", "Veg", "4")], own).rooms[0].tables[0].zones).toMatchObject([
      { kind: "empty", firstLabel: "Z", lastLabel: "Y", count: 2 },
      { kind: "zone", label: "C" },
      { kind: "zone", label: "B2" },
    ]);
  });
});

test("every room is in `all`, also one with only dried batches or nothing (T188)", () => {
  const { rooms: shown, all } = roomGroups([batch("a1", "Veg", "A1")], rooms, [{ zoneId: "F1", plantCount: 2 }]);
  expect(shown).toHaveLength(1);
  expect(all.map((r) => r.name)).toEqual(rooms.map((r) => r.name));
  const flower = all.find((r) => r.tables.some((t) => t.hasDried))!;
  expect(flower.batchCount).toBe(0);
});

test("`used` has what stands in each zone that can free up by itself (T177)", () => {
  const hidden = rooms.map((r) => ({
    ...r,
    tables: r.tables.map((t) => ({ ...t, zones: t.zones.map((z) => (z.id === "B1" ? { ...z, isHidden: true as const } : z)) })),
  }));
  const { all } = roomGroups(
    [batch("a", "Flower", "A1"), batch("b", "Drying", "A1"), batch("gone", "Flower", "A1", 1, { plantCount: 0 }), batch("h", "Veg", "B1"), batch("f", "Flower", "F1")],
    hidden,
    [{ zoneId: "F1", plantCount: 2 }],
  );
  // Not the hidden zone, nor the one that also holds a dried batch.
  expect(all.flatMap((r) => r.tables.flatMap((t) => t.used.map((z) => z.map((b) => b.id))))).toEqual([["a", "b"]]);
});

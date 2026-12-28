import { describe, expect, it } from "vitest";
import type { RoomOption } from "./batch-form";
import { enterTakes, findPlaces, findZones, hasWords, pickable, zonePlaces } from "./zone-search";

const table = (room: string, name: string, labels: string[]) => ({
  id: `${room}-${name}`,
  name,
  zones: labels.map((label) => ({ id: `${room}/${name}/${label}`, label })),
});
const rooms: RoomOption[] = [
  {
    id: "f1",
    name: "Flower room 1",
    tables: [
      table("f1", "Bench 1", ["A1", "A2", "A10"]),
      table("f1", "Bench 2", ["A1", "A2", "A10"]),
      table("f1", "Bench 12", ["A1", "A2"]),
    ],
  },
  { id: "v2", name: "Veg room 2", tables: [table("v2", "Bench 1", ["A1"]), table("v2", "Tent1", ["1", "2"])] },
];
const places = zonePlaces(rooms);
const find = (typed: string) => findZones(places, typed).map((z) => z.id);

describe("finding a zone by typing (T100)", () => {
  it("names each zone with its room and table", () => {
    expect(places[0]).toMatchObject({ name: "Flower room 1 · Bench 1 · A1", roomId: "f1", tableId: "f1-Bench 1" });
  });

  it("never cuts a number in half", () => {
    expect(find("flower bench 2 a1")).toEqual(["f1/Bench 2/A1"]);
    expect(find("bench 12 a2")).toEqual(["f1/Bench 12/A2"]);
  });

  it("puts the words as typed first", () => {
    // Veg room 2 has a Bench 1 · A1 too: every word is there, but not in that order.
    expect(find("bench 2 a1")).toEqual(["f1/Bench 2/A1", "v2/Bench 1/A1"]);
  });

  it("doesn't take the 1 in A1 for a table number", () => {
    expect(find("veg bench 2 a1")).toEqual(["v2/Bench 1/A1"]);
    expect(find("veg 1 a1")).toEqual(["v2/Bench 1/A1"]);
    expect(find("veg 9 a1")).toEqual([]);
  });

  it("lists every A1 for A1 alone", () => {
    expect(find("A1")).toEqual(["f1/Bench 1/A1", "f1/Bench 2/A1", "f1/Bench 12/A1", "v2/Bench 1/A1"]);
  });

  it("takes the words in any order, with capitals and dots", () => {
    expect(find("a10 BENCH 2")).toEqual(["f1/Bench 2/A10"]);
    expect(find("Flower room 1 · Bench 2 · A10")).toEqual(["f1/Bench 2/A10"]);
  });

  it("finds labels that are only a number", () => {
    expect(find("tent1 2")).toEqual(["v2/Tent1/2", "v2/Tent1/1"]);
  });

  it("finds nothing for nothing, or for only signs", () => {
    expect(find("  ")).toEqual([]);
    expect(find("(*")).toEqual([]);
  });
});

describe("typing one step at a time (T100)", () => {
  const apt: RoomOption[] = [
    { id: "af", name: "Apt Flower", tables: [table("af", "Table 1", ["A1", "A2", "A10"]), table("af", "Table 2", ["A1"])] },
    { id: "av", name: "Apt Veg", tables: [table("av", "Shelf 1", ["A1"]), table("av", "Shelf 2", ["A1"])] },
    { id: "g", name: "Garage", tables: [table("g", "Table 1", ["A1"])] },
  ];
  const names = (typed: string, open: { roomId?: string; tableId?: string } = {}) =>
    findPlaces(apt, zonePlaces(apt), open, typed).map((f) => f.name);

  it("lists only rooms first", () => {
    expect(names("apt")).toEqual(["Apt Flower", "Apt Veg"]);
    expect(names("APT fl")).toEqual(["Apt Flower"]);
    expect(findPlaces(apt, zonePlaces(apt), {}, "apt veg")).toEqual([{ name: "Apt Veg", roomId: "av" }]);
  });

  it("lists the open room's tables, then the open table's zones", () => {
    expect(names("tab", { roomId: "af" })).toEqual(["Table 1", "Table 2"]);
    expect(names("a1", { roomId: "af", tableId: "af-Table 1" })).toEqual(["A1", "A10"]);
  });

  it("goes on to tables and zones if no room fits", () => {
    expect(names("table 1")).toEqual(["Apt Flower · Table 1", "Garage · Table 1"]);
    expect(names("apt flower table 1 a2")).toEqual(["Apt Flower · Table 1 · A2"]);
    expect(names("table 2 a1", { roomId: "af" })).toEqual(["Apt Flower · Table 2 · A1"]);
  });

  it("finds another room from inside one", () => {
    expect(names("apt veg", { roomId: "af", tableId: "af-Table 1" })).toEqual(["Apt Veg"]);
  });

  it("opens another table by name from an open one, without picking a zone", () => {
    expect(findPlaces(apt, zonePlaces(apt), { roomId: "af", tableId: "af-Table 1" }, "table 2")).toEqual([
      { name: "Table 2", roomId: "af", tableId: "af-Table 2" },
    ]);
  });

  it("only takes a zone on Enter if it's clear which one", () => {
    const enter = (typed: string, open: { roomId?: string; tableId?: string } = {}) =>
      enterTakes(findPlaces(apt, zonePlaces(apt), open, typed), typed)?.name;
    expect(enter("apt")).toBe("Apt Flower");
    expect(enter("a1")).toBeUndefined();
    expect(enter("apt flower table 1 a2")).toBe("Apt Flower · Table 1 · A2");
    expect(enter("a1", { roomId: "af", tableId: "af-Table 1" })).toBe("A1");
    expect(enter("a", { roomId: "af", tableId: "af-Table 1" })).toBeUndefined();
    expect(enter("attic")).toBeUndefined();
  });

  it("finds nothing for nothing, or for what isn't there", () => {
    expect(names(" ")).toEqual([]);
    expect(names("attic")).toEqual([]);
  });
});

it("only offers what isn't hidden, unless a batch stands there (T65, T68)", () => {
  const hidden = { isHidden: true as const };
  const bench = { id: "b", name: "Bench", zones: [{ id: "a1", label: "A1" }, { id: "c1", label: "C1", ...hidden }] };
  const tent = { id: "t", name: "Tent", zones: [{ id: "t1", label: "A1", ...hidden }] };
  const all: RoomOption[] = [{ id: "r", name: "Room", tables: [bench, tent] }, { id: "old", name: "Old", tables: [tent] }];
  const ids = (list: RoomOption[]) => zonePlaces(list).map((z) => `${z.roomId}/${z.id}`);
  expect(ids(pickable(all))).toEqual(["r/a1"]);
  expect(pickable(all)[0].tables).toHaveLength(1);
  expect(ids(pickable(all, new Set(["c1"])))).toEqual(["r/a1", "r/c1"]);
});

describe("hasWords, the Rooms page's search (T303)", () => {
  const room = "Flower room 1 flower Bench 12 Tent A";
  it("finds a room by its name, type or tables, in any order", () => {
    for (const typed of ["", " ", "flower", "1 ROOM", "tent", "bench 12", "tent flower"]) {
      expect(hasWords(room, typed), typed).toBe(true);
    }
  });
  it("never cuts a number in half, and needs every word", () => {
    for (const typed of ["bench 2", "room 11", "flower veg"]) expect(hasWords(room, typed), typed).toBe(false);
  });
});

describe("a zone with a label of its own (T265)", () => {
  const own: RoomOption[] = [
    {
      id: "f",
      name: "Flower",
      tables: [{ id: "t", name: "Table 1", zones: [{ id: "back", label: "Back left", spot: "A1" }, { id: "a2", label: "A2", spot: "A2" }, { id: "swap", label: "A1", spot: "B1" }] }],
    },
  ];
  const onTable = (typed: string) => findPlaces(own, zonePlaces(own), { roomId: "f", tableId: "t" }, typed);

  it("is found by its spot too, after a zone called that", () => {
    expect(findZones(zonePlaces(own), "a1").map((z) => z.id)).toEqual(["swap", "back"]);
    expect(findZones(zonePlaces(own), "flower a1").map((z) => z.id)).toEqual(["swap", "back"]);
    expect(findZones(zonePlaces(own), "back left").map((z) => z.id)).toEqual(["back"]);
    expect(onTable("a1").map((f) => f.zoneId)).toEqual(["swap", "back"]);
  });
  it("is taken on Enter by its label first, then its spot", () => {
    expect(enterTakes(onTable("a1"), "a1")?.zoneId).toBe("swap");
    expect(enterTakes(onTable("b1"), "b1")?.zoneId).toBe("swap");
    expect(enterTakes(onTable("back left"), "back left")?.zoneId).toBe("back");
  });
  it("isn't taken on Enter by its spot while no table is open, since another table can have that spot too", () => {
    const two: RoomOption[] = [{ ...own[0], tables: [table("f", "Table 0", ["A1", "A2"]), ...own[0].tables] }];
    for (const open of [{}, { roomId: "f" }]) {
      const found = findPlaces(two, zonePlaces(two), open, "a1");
      expect(found.length).toBeGreaterThan(1);
      expect(enterTakes(found, "a1")).toBeUndefined();
    }
  });
});

import { describe, expect, it } from "vitest";
import type { RoomOption } from "./batch-form";
import { findZones, zonePlaces } from "./zone-search";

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

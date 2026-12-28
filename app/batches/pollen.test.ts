import { describe, expect, it } from "vitest";
import type { RoomOption } from "./batch-form";
import { pollenAhead, pollenRisks, splitPollenAhead } from "./pollen";
import type { ZoneBatch } from "./zone-use";

const room = (id: string): RoomOption => ({ id, name: id, tables: [{ id: `${id}-t`, name: "Table 1", zones: [{ id: `${id}-z`, label: "A1" }] }] });
const rooms = [room("flower"), room("veg")];
type Batch = Parameters<typeof pollenRisks>[0][number];
const batch = (id: string, more: Partial<Batch> = {}): Batch => ({ id, sex: null, stage: "Flower", plantCount: 2, zoneId: "flower-z", ...more });
const male = batch("male", { sex: "male", stage: "Veg" });
const found = (...batches: Batch[]) => pollenRisks(batches, rooms).map((r) => [r.name, ...r.risks.map((b) => b.id)]);

describe("pollenRisks (T292)", () => {
  it("finds a male or a herm in a room with other batches in flower", () => {
    expect(found(male, batch("girl", { sex: "female" }))).toEqual([["flower", "male"]]);
    expect(found(batch("hermed", { sex: "female", herm: "own" }), batch("girl"))).toEqual([["flower", "hermed"]]);
    expect(found(batch("cleaned", { herm: "dealt with" }), batch("girl"))).toEqual([]);
    // Two herms can seed each other, and a male that hermed is named once.
    expect(found(batch("a", { herm: "own" }), batch("b", { herm: "before split" }))).toEqual([["flower", "a", "b"]]);
    expect(found({ ...male, herm: "own" }, batch("girl"))).toEqual([["flower", "male"]]);
  });

  it("says nothing without anything to protect", () => {
    expect(found(male)).toEqual([]);
    expect(found(batch("hermed", { herm: "own" }))).toEqual([]);
    expect(found(male, batch("another", { sex: "male" }))).toEqual([]);
    expect(found(male, batch("veg", { stage: "Veg" }))).toEqual([]);
    expect(found(male, batch("cut", { stage: "Drying" }))).toEqual([]);
    expect(found(male, batch("girl", { zoneId: "veg-z" }))).toEqual([]);
    expect(found(male, batch("gone", { plantCount: 0 }))).toEqual([]);
  });

  it("counts a plant in a hidden zone, which is still in the room", () => {
    const hidden = rooms.map((r) => ({ ...r, tables: r.tables.map((t) => ({ ...t, zones: t.zones.map((z) => ({ ...z, isHidden: true as const })) })) }));
    expect(pollenRisks([male, batch("girl")], hidden)).toHaveLength(1);
  });

  it("stops once the male has no plants left, or no zone", () => {
    expect(found({ ...male, plantCount: 0 }, batch("girl"))).toEqual([]);
    expect(found({ ...male, zoneId: undefined }, batch("girl"))).toEqual([]);
  });
});

describe("pollenAhead (T294)", () => {
  const b = (id: string, more: Partial<ZoneBatch> = {}): ZoneBatch => ({ id, strainName: "Gelato", phenoNumber: 1, label: id, plantCount: 1, ...more });
  const he = b("he", { pollen: "male" });
  const girl = b("girl", { canBeSeeded: true });
  const other = { ...room("dry"), type: "drying" as const };
  const ahead = (use: Record<string, ZoneBatch[]>, zoneId: string, ...moving: ZoneBatch[]) => {
    const found = pollenAhead(use, [...rooms, other], zoneId, moving);
    return found && [found.roomName, found.coming.map((m) => m.id), found.hasFlower, found.there.map((m) => m.id)];
  };

  it("says it when a male comes in, or when flowering plants come to him", () => {
    expect(ahead({ "veg-z": [he], "flower-z": [girl] }, "flower-z", he)).toEqual(["flower", ["he"], true, []]);
    expect(ahead({ "veg-z": [he], "flower-z": [girl] }, "veg-z", girl)).toEqual(["veg", [], false, ["he"]]);
  });

  it("also for a batch with no zone yet, which isn't in any zone's list", () => {
    expect(ahead({ "flower-z": [girl] }, "flower-z", he)).toEqual(["flower", ["he"], true, []]);
  });

  it("says both when each side has one", () => {
    const him = b("him", { pollen: "male" });
    expect(ahead({ "flower-z": [girl, him] }, "flower-z", he, b("new", { canBeSeeded: true }))).toEqual(["flower", ["he"], true, ["him"]]);
  });

  it("counts two that are moved together", () => {
    expect(ahead({ "flower-z": [he, girl] }, "veg-z", he, girl)).toEqual(["veg", ["he"], false, []]);
  });

  it("says nothing inside the same room, without anything in flower, or in a drying room", () => {
    expect(ahead({ "flower-z": [he, girl] }, "flower-z", he)).toBeUndefined();
    expect(ahead({ "veg-z": [he], "flower-z": [b("veg")] }, "flower-z", he)).toBeUndefined();
    expect(ahead({ "veg-z": [he], "flower-z": [b("him", { pollen: "male" })] }, "flower-z", he)).toBeUndefined();
    expect(ahead({ "veg-z": [he], "flower-z": [girl] }, "dry-z", he, girl)).toBeUndefined();
    expect(ahead({ "veg-z": [he], "flower-z": [girl] }, "", he)).toBeUndefined();
  });
});

describe("splitPollenAhead (T301)", () => {
  const b = (id: string, more: Partial<ZoneBatch> = {}): ZoneBatch => ({ id, strainName: "Gelato", phenoNumber: 1, label: id, plantCount: 1, ...more });
  const he = b("he", { pollen: "male" });
  const girl = b("girl", { canBeSeeded: true });
  // A flower room with a free zone next to the two that are used.
  const zones = ["he-z", "girl-z", "free-z"].map((id) => ({ id, label: id }));
  const flower: RoomOption = { id: "flower", name: "flower", tables: [{ id: "t", name: "Table 1", zones }] };
  const use = { "he-z": [he], "girl-z": [girl] };
  const ahead = (zoneId: string, batch: ZoneBatch, from: Record<string, ZoneBatch[]> = use) => {
    const found = splitPollenAhead(from, [flower, room("veg")], zoneId, batch);
    return found && [found.coming.map((m) => m.id), found.hasFlower, found.there.map((m) => m.id)];
  };

  it("says it for another zone in the room the batch is in already", () => {
    expect(ahead("free-z", he)).toEqual([["he"], true, []]);
    expect(ahead("free-z", girl)).toEqual([[], false, ["he"]]);
  });

  it("still says it for a zone in another room", () => {
    expect(ahead("free-z", he, { "veg-z": [he], "girl-z": [girl] })).toEqual([["he"], true, []]);
  });

  it("says nothing for the zone it's in now, or without anything in flower", () => {
    expect(ahead("he-z", he)).toBeUndefined();
    expect(ahead("free-z", he, { "he-z": [he] })).toBeUndefined();
    // A lone herm in flower (T298).
    const hermed = b("hermed", { pollen: "own", canBeSeeded: true });
    expect(ahead("free-z", hermed, { "he-z": [hermed] })).toBeUndefined();
    expect(ahead("free-z", he, { "he-z": [he], "girl-z": [b("veg")] })).toBeUndefined();
  });

  it("says it when two parts of a hermed batch in flower go to one empty room (T298)", () => {
    const hermed = b("hermed", { pollen: "own", canBeSeeded: true });
    const split = (others: string[], from: Record<string, ZoneBatch[]> = { "veg-z": [hermed] }) =>
      splitPollenAhead(from, [flower, room("veg")], "free-z", hermed, others);
    expect(split(["he-z"])).toMatchObject({ coming: [{ id: "hermed" }], hasFlower: false, there: [] });
    expect(split(["veg-z"])).toBeUndefined();
    expect(split([])).toBeUndefined();
    // They stood together in this room already.
    expect(split(["he-z"], { "girl-z": [hermed] })).toBeUndefined();
  });
});

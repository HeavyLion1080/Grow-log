import { describe, expect, it } from "vitest";
import type { RoomOption } from "./batch-form";
import { pollenRisks } from "./pollen";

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

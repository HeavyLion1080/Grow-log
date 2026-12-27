import { describe, expect, it } from "vitest";
import { harvestRoomFor, linkedForm, menuItems } from "./batch-menu";
import { NO_ZONE } from "./checklist-groups";

const all = { hasStrain: true, hasPheno: true, hasRoom: true, currentCount: 2, harvestableCount: 2, waterableCount: 1 };

describe("menuItems (T185)", () => {
  it("lists every form that can be used, in order", () => {
    expect(menuItems(all)).toEqual(["pop", "add", "existing", "move", "harvest", "note", "see", "water"]);
  });

  it("needs two batches to move or note, and two in flower to harvest", () => {
    expect(menuItems({ ...all, currentCount: 1, harvestableCount: 1 })).toEqual(["pop", "add", "existing", "water"]);
    expect(menuItems({ ...all, waterableCount: 0 })).not.toContain("water");
  });

  it("needs a room to add, and a pheno except for Pop seeds", () => {
    expect(menuItems({ ...all, hasPheno: false })).toEqual(["pop", "move", "harvest", "note", "see", "water"]);
    expect(menuItems({ ...all, hasRoom: false })).toEqual(["move", "harvest", "note", "see", "water"]);
    expect(menuItems({ ...all, hasStrain: false, hasPheno: false })).toEqual(["move", "harvest", "note", "see", "water"]);
  });
});

describe("linkedForm (T180, T215)", () => {
  const strains = [{ id: "s", phenos: [{ id: "p" }] }];

  it("reads which form a link asks for", () => {
    expect(linkedForm("?pop=s", strains, strains)).toEqual({ kind: "pop", param: "pop", strainId: "s" });
    expect(linkedForm("?cut=p", strains, strains)).toEqual({ kind: "add", param: "cut", strainId: "s", phenoId: "p" });
  });

  it("ignores what isn't listed", () => {
    expect(linkedForm("", strains, strains)).toBeUndefined();
    expect(linkedForm("?pop=gone&cut=gone", strains, strains)).toBeUndefined();
    expect(linkedForm("?pop=s&cut=p", [], [])).toBeUndefined();
  });
});

describe("harvestRoomFor (T187)", () => {
  const rooms = [
    { id: "r1", tables: [{ zones: [{ id: "a" }, { id: "b" }] }] },
    { id: "r2", tables: [{ zones: [{ id: "c" }] }] },
  ];
  const batch = (id: string, zoneId: string | null, more: { stage?: "Veg" | "Flower"; plantCount?: number } = {}) => ({
    id,
    zoneId,
    stage: "Flower" as const,
    plantCount: 2,
    ...more,
  });
  const one = batch("1", "a");

  it("is the batch's room if another batch there can be harvested", () => {
    expect(harvestRoomFor(one, [one, batch("2", "b")], rooms)).toBe("r1");
    const loose = batch("1", null);
    expect(harvestRoomFor(loose, [loose, batch("2", null)], rooms)).toBe(NO_ZONE);
  });

  it("is nothing otherwise", () => {
    const others = [batch("2", "c"), batch("3", "b", { stage: "Veg" }), batch("4", "b", { plantCount: 0 })];
    expect(harvestRoomFor(one, [one, ...others], rooms)).toBeUndefined();
    const veg = batch("1", "a", { stage: "Veg" });
    expect(harvestRoomFor(veg, [veg, batch("2", "b")], rooms)).toBeUndefined();
  });
});

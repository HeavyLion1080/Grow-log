import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Stage } from "./batch-status";
import { roomGroups } from "./room-groups";
import { stageGroups } from "./stage-groups";
import { freeText, inZoneText, zoneSpace, zoneUse } from "./zone-use";

const batch = (id: string, zoneId: string | null, more: object = {}) => ({
  id,
  zoneId,
  strainName: "Gelato",
  phenoNumber: 4,
  label: id,
  stage: "Veg" as Stage,
  stageStartedAt: new Date(Date.UTC(2026, 11, 1, 12)),
  isMother: false,
  isSplitUndone: false,
  splitInto: undefined as unknown[] | undefined,
  plantCount: 2,
  ...more,
});

describe("zoneUse (T217)", () => {
  const batches = [
    batch("young", "A1", { stageStartedAt: new Date(Date.UTC(2026, 11, 9, 12)) }),
    batch("old", "A1", { phenoNumber: 7 }),
    batch("clone", "A1", { stage: "Clone" }),
    batch("dried", "A2", { stage: "Dried" }),
    batch("archived", "A3", { stage: "Archived" }),
    batch("split", "A3", { splitInto: [{}] }),
    batch("undone", "A3", { isSplitUndone: true }),
    batch("dead", "A3", { plantCount: 0 }),
    batch("nowhere", null),
  ];
  const zones = ["A1", "A2", "A3", "A4"].map((id) => ({ id, label: id }));

  it("only counts current batches with plants, in Home's order", () => {
    const use = zoneUse(batches);
    expect(Object.keys(use)).toEqual(["A1", "A2"]);
    expect(use.A1.map((b) => b.id)).toEqual(["clone", "old", "young"]);
    expect(use.A2[0].isDried).toBe(true);
  });

  it("marks what pollenAhead needs, only while growing (T294)", () => {
    const { A1 } = zoneUse([
      batch("male", "A1", { sex: "male", herm: "own" }),
      batch("herm", "A1", { herm: "before split", stage: "Flower" }),
      batch("cut", "A1", { sex: "male", stage: "Drying" }),
    ]);
    expect(Object.fromEntries(A1.map(({ id, pollen, canBeSeeded }) => [id, [pollen, canBeSeeded]]))).toEqual({
      male: ["male", undefined], herm: ["before split", true], cut: [undefined, undefined],
    });
  });

  it("finds as many free zones as Home by room", () => {
    const onHome = stageGroups(batches).groups.flatMap((g) => g.batches);
    const dried = batches.filter((b) => b.stage === "Dried");
    const [room] = roomGroups(onHome, [
      { id: "r", name: "Room", tables: [{ id: "t", name: "Table", zones }] },
    ], dried).rooms;
    expect(zoneSpace(zones, zoneUse(batches))).toEqual({
      zoneCount: room.tables[0].zoneCount,
      freeZones: room.tables[0].freeZones,
    });
  });

  it("says it in words", () => {
    const use = zoneUse(batches);
    expect(inZoneText(use.A1)).toBe("Gelato #4 (2 plants), Gelato #7 (2 plants), Gelato #4 (2 plants)");
    expect(inZoneText(use.A2)).toBe("Gelato #4 (2 plants, put away)");
    expect(inZoneText(use.A4)).toBe("empty");
    expect(freeText({ zoneCount: 8, freeZones: 3 })).toBe("3 of 8 zones free");
    expect(freeText({ zoneCount: 1, freeZones: 1 })).toBe("1 of 1 zone free");
    expect(freeText({ zoneCount: 8, freeZones: 0 })).toBe("full");
  });
});

it("every part of a page with a zone picker says what's in each zone", () => {
  const appDir = join(__dirname, "..");
  const pages = readdirSync(appDir, { recursive: true, encoding: "utf8" }).filter((f) => /page\.tsx$/.test(f));
  // Each component of a page by itself, since each needs its own.
  const parts = pages.flatMap((f) =>
    readFileSync(join(appDir, f), "utf8")
      .split(/^(?=(?:export default )?(?:async )?function )/m)
      .map((text) => ({ f, text })),
  );
  const withPicker = parts.filter((p) =>
    /<(BatchForm|BatchForms|PlantsStep|MoveBatch|SplitBatch)\b/.test(p.text),
  );
  expect(withPicker.length).toBeGreaterThanOrEqual(3);
  for (const { f, text } of withPicker) expect(text, f).toContain("<ZoneUseProvider");
});

it("Wrong zone doesn't, since it corrects the past", () => {
  const text = readFileSync(join(__dirname, "void-event-form.tsx"), "utf8");
  expect(text.match(/<ZonePick/g)).toHaveLength(1);
  expect(text).toMatch(/<ZonePick[^>]*showsUse=\{false\}/);
});

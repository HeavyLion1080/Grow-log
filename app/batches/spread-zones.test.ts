import { expect, it } from "vitest";
import { spreadZones } from "./spread-zones";
import type { ZoneUse } from "./zone-use";

const zones = (...labels: string[]) => ({ zones: labels.map((label) => ({ id: label, label })) });
const rooms = [{ tables: [zones("A1", "A2", "A3", "A4", "B1"), zones("C1", "C2")] }];
const used = { A1: [], A3: [] } as ZoneUse;

it("goes on from the picked zone over its own table, one each", () => {
  expect(spreadZones(rooms, {}, "A2", 3).map((z) => z.label)).toEqual(["A2", "A3", "A4"]);
});

it("skips zones in use, but never the one that was picked", () => {
  expect(spreadZones(rooms, used, "A1", 3).map((z) => z.label)).toEqual(["A1", "A2", "A4"]);
});

it("gives fewer when the table is full, and none for a zone that isn't there", () => {
  expect(spreadZones(rooms, used, "A4", 5).map((z) => z.label)).toEqual(["A4", "B1"]);
  expect(spreadZones(rooms, {}, "gone", 5)).toEqual([]);
});

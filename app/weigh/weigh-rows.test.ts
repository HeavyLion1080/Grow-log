import { describe, expect, test } from "vitest";
import type { Stage } from "../batches/batch-status";
import { leftToWeigh, openingStep, weighRooms, type WeighBatch, type ZonePlace } from "./weigh-rows";

const TZ = "America/New_York";
// Noon UTC is 7 am in New York, so the same day.
const at = (day: number) => new Date(Date.UTC(2026, 11, day, 12));

const places = new Map<string, ZonePlace>([
  ["f-a10", { roomId: "flower", roomName: "Flower", tableName: "Table 1", label: "A10" }],
  ["f-a2", { roomId: "flower", roomName: "Flower", tableName: "Table 1", label: "A2" }],
  ["f2-a1", { roomId: "flower", roomName: "Flower", tableName: "Table 2", label: "A1" }],
  ["d-a1", { roomId: "dry", roomName: "Dry room", tableName: "Rack", label: "A1" }],
]);

const batch = (id: string, stage: Stage, zoneId: string | undefined, more: Partial<WeighBatch> = {}) => ({
  id,
  name: `Gelato #${id}`,
  label: "Dec clones",
  stage,
  zoneId,
  harvests: [],
  dryDones: [],
  ...more,
});

const harvest = (day: number, weightGrams: number | null) => ({ id: `h${day}`, occurredAt: at(day), weightGrams });

describe("weighRooms", () => {
  test("harvest lists flower batches by table and zone, room by room", () => {
    const rooms = weighRooms(
      [
        batch("1", "Flower", "f2-a1"),
        batch("2", "Flower", "f-a10"),
        batch("3", "Flower", "f-a2"),
        batch("4", "Veg", "f-a2"),
        batch("5", "Flower", undefined),
      ],
      places,
      ["flower", "dry"],
      { step: "harvested", day: "2026-12-31", timeZone: TZ },
    );
    expect(rooms.map((r) => [r.id, r.rows.map((row) => [row.batch.id, row.status])])).toEqual([
      ["flower", [["3", "to weigh"], ["2", "to weigh"], ["1", "to weigh"]]],
      ["none", [["5", "to weigh"]]],
    ]);
  });

  test("a batch harvested on the picked day shows as done, one without a weight on any day", () => {
    const rooms = weighRooms(
      [
        batch("today", "Drying", "f-a2", { harvests: [harvest(31, 450)] }),
        batch("earlier", "Drying", "f-a10", { harvests: [harvest(30, 400)] }),
        batch("no weight", "Drying", "f2-a1", { harvests: [harvest(29, null)] }),
      ],
      places,
      ["flower"],
      { step: "harvested", day: "2026-12-31", timeZone: TZ },
    );
    expect(rooms[0].rows.map((r) => [r.batch.id, r.status])).toEqual([
      ["today", "done"],
      ["no weight", "no weight"],
    ]);
  });

  test("dry done lists drying batches, and dried ones like harvest does", () => {
    const rooms = weighRooms(
      [
        batch("drying", "Drying", "d-a1", { harvests: [harvest(31, 450)] }),
        batch("dried", "Dried", "d-a1", {
          dryDones: [{ id: "d", occurredAt: at(12), weightGrams: 98 }],
        }),
        batch("flower", "Flower", "f-a2"),
      ],
      places,
      ["flower", "dry"],
      { step: "dry_done", day: "2026-12-12", timeZone: TZ },
    );
    expect(rooms.map((r) => [r.id, r.rows.map((row) => [row.batch.id, row.status])])).toEqual([
      ["dry", [["dried", "done"], ["drying", "to weigh"]]],
    ]);
  });
});

describe("what's left, and the step it opens on (T196)", () => {
  const drying = batch("drying", "Drying", "d-a1", { harvests: [harvest(31, 450)] });
  const unweighed = batch("no weight", "Drying", "d-a1", { harvests: [harvest(30, null)] });
  const flower = batch("flower", "Flower", "f-a2");

  test("counts only batches with a missing weight", () => {
    const batches = [drying, unweighed, flower, batch("veg", "Veg", "f-a2")];
    // In flower, and harvested with no weight.
    expect(leftToWeigh(batches, "harvested")).toBe(2);
    expect(leftToWeigh(batches, "dry_done")).toBe(2);
    const dried = batch("dried", "Dried", "d-a1", {
      dryDones: [{ id: "d", occurredAt: at(12), weightGrams: 98 }],
    });
    expect(leftToWeigh([dried], "dry_done")).toBe(0);
  });

  test("opens on Dry done only when no wet weight is left and a dry one is", () => {
    expect(openingStep({ harvested: 0, dry_done: 3 })).toBe("dry_done");
    expect(openingStep({ harvested: 1, dry_done: 3 })).toBe("harvested");
    expect(openingStep({ harvested: 0, dry_done: 0 })).toBe("harvested");
  });
});

describe("trimmed weights and heights (T253, T249)", () => {
  const trim = (day: number, isMore = false) => ({ id: `t${day}`, occurredAt: at(day), weightGrams: 100, isMore });
  const rows = (step: "trimmed" | "height", list: WeighBatch[]) =>
    weighRooms(list, places, ["flower"], { step, day: "2026-12-31", timeZone: TZ }).flatMap((r) => r.rows.map((row) => [row.batch.id, row.status]));

  test("a dried batch waits for a trimmed weight until all of it is trimmed", () => {
    expect(
      rows("trimmed", [
        batch("1", "Dried", "f-a2"),
        batch("2", "Dried", "f-a2", { trims: [trim(30)] }),
        batch("3", "Dried", "f-a2", { trims: [trim(30, true)] }),
        batch("4", "Dried", "f-a2", { trims: [trim(30, true), trim(31)] }),
        batch("5", "Drying", "f-a2"),
      ]),
    ).toEqual([["1", "to weigh"], ["3", "to weigh"], ["4", "done"]]);
  });

  test("every plant in veg or flower can be measured, once a day", () => {
    const measured = { heights: [{ id: "h", occurredAt: at(31), weightGrams: null, heightCm: 50 }] };
    expect(
      rows("height", [batch("1", "Veg", "f-a2"), batch("2", "Flower", "f-a2", measured), batch("3", "Clone", "f-a2"), batch("4", "Veg", "f-a2", { plantCount: 0 }), batch("5", "Dried", "f-a2")]),
    ).toEqual([["1", "to weigh"], ["2", "done"]]);
  });
});

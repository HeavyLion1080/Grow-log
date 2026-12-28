import { describe, expect, it } from "vitest";
import { batchStatus } from "./batch-status";
import { stagePeriods } from "./day-counter";
import { beforeCutError, leftBehindError } from "./dry";
import { extractTitle, extractYields, readExtract } from "./extracts";
import { orderWarning, stepsFor } from "./stage-order";
import { batchWeights } from "./weights";
import { batchSpaces, perSquareFoot } from "./yield-space";
import type { EventType } from "../../db/event-types";

const on = (type: EventType, day: number, rest = {}) => ({
  id: `${type}${day}`, type, occurredAt: new Date(Date.UTC(2026, 0, day, 12)), zoneId: null as string | null, lossCount: null, weightGrams: null as number | null, weighedAs: null, isEstimated: false, notes: null, ...rest,
});

describe("a harvest for hash (T127)", () => {
  const start = [on("sown", 1), on("flipped", 10)];
  it("is Frozen, with no days counted", () => {
    const events = [...start, on("frozen", 20)];
    expect(batchStatus(4, events).stage).toBe("Frozen");
    expect(stagePeriods(events).at(-1)?.stage).toBe("Frozen");
  });
  it("leaves the rest drying when only part of it is frozen, in any order", () => {
    expect(batchStatus(4, [...start, on("harvested", 20), on("frozen", 20)]).stage).toBe("Drying");
    expect(batchStatus(4, [...start, on("frozen", 20), on("harvested", 21)]).stage).toBe("Drying");
    expect(batchStatus(4, [...start, on("harvested", 20), on("dry_done", 28), on("frozen", 29)]).stage).toBe("Dried");
  });
  it("has its own wet weight, and no per plant if part was dried", () => {
    const frozen = on("frozen", 20, { weightGrams: 800 });
    expect(batchWeights([...start, frozen], 4)).toMatchObject({ wet: undefined, frozen: { grams: 800, perPlant: 200 } });
    const both = batchWeights([...start, on("harvested", 20, { weightGrams: 400 }), frozen], 4);
    expect(both.wet).toMatchObject({ grams: 400, perPlant: undefined });
    expect(both.frozen).toMatchObject({ grams: 800, perPlant: undefined });
  });
  it("counts as the harvest in the order of the grow", () => {
    const logged: EventType[] = ["sown", "to_veg", "flipped"];
    expect(orderWarning("frozen", stepsFor(false), logged, logged)).toBeUndefined();
    expect(orderWarning("frozen", stepsFor(false), [...logged, "harvested"], [...logged, "harvested"])).toContain("already been harvested");
    expect(stepsFor(false)).not.toContain("frozen");
  });
});

describe("washes and presses (T126)", () => {
  it("says what came out, or that it isn't weighed yet", () => {
    expect(extractTitle({ type: "washed", weightGrams: 1000, outGrams: 40, aspect: "fresh_frozen" })).toBe("Washed 1,000 g (35.3 oz) fresh frozen, 40 g (1.41 oz) hash, 4%");
    expect(extractTitle({ type: "washed", weightGrams: 1000, outGrams: null, aspect: "dried" })).toBe("Washed 1,000 g (35.3 oz) dried, hash not weighed yet");
  });
  it("never mixes fresh frozen and dried, and leaves out what isn't weighed", () => {
    const yields = extractYields([
      on("washed", 1, { weightGrams: 1000, outGrams: 40, aspect: "fresh_frozen" }),
      on("washed", 2, { weightGrams: 1000, outGrams: 60, aspect: "fresh_frozen" }),
      on("washed", 3, { weightGrams: 500, outGrams: null, aspect: "fresh_frozen" }),
      on("washed", 4, { weightGrams: 100, outGrams: 15, aspect: "dried" }),
      on("pressed", 5, { weightGrams: 40, outGrams: 28, aspect: "hash" }),
    ]);
    expect(yields.map((y) => [y.name, y.percent, y.times])).toEqual([["Hash from fresh frozen", "5%", 2], ["Hash from dried", "15%", 1], ["Rosin from hash", "70%", 1]]);
  });
  it("reads the form", () => {
    const read = (fields: Record<string, string>) => readExtract("washed", (n) => fields[n] ?? "");
    expect(read({ madeFrom: "dried", dryWeight: "100", made: "" }).value).toEqual({ weightGrams: 100, outGrams: null, aspect: "dried" });
    expect(read({ madeFrom: "hash", dryWeight: "100" }).error).toContain("fresh frozen or dried");
    expect(read({ madeFrom: "dried", dryWeight: "100", made: "101" }).error).toContain("More came out");
    expect(read({ madeFrom: "dried" }).error).toContain("how much went in");
  });
  it("needs a harvest, which then can't be undone", () => {
    const frozen = on("frozen", 20);
    const washed = on("washed", 22, { weightGrams: 100 });
    expect(beforeCutError([on("sown", 1)], "2026-01-22", "UTC")).toContain("no harvest yet");
    expect(beforeCutError([frozen], "2026-01-19", "UTC")).toContain("Pick that day or later");
    expect(beforeCutError([frozen], "2026-01-20", "UTC")).toBeUndefined();
    expect(leftBehindError([frozen, washed], frozen)).toContain("wash or press");
    expect(leftBehindError([on("harvested", 19), frozen, washed], frozen)).toBeUndefined();
  });
});

describe("grams per square foot (T128)", () => {
  const tables = new Map([["a1", { tableId: "a", sqFt: 32 }], ["a2", { tableId: "a", sqFt: 32 }], ["b1", { tableId: "b" }]]);
  const grown = (id: string, zoneId: string, plants: number, harvestDay?: number, grams = 0) => ({
    id, startingPlantCount: plants,
    history: [on("sown", 1), on("moved", 1, { zoneId }), ...(harvestDay ? [on("harvested", harvestDay), on("moved", harvestDay, { zoneId: "b1" }), on("dry_done", harvestDay + 9, { weightGrams: grams })] : [])],
  });
  it("gives a batch the whole table when it's alone on it", () => {
    const b = grown("1", "a1", 4, 20, 1600);
    const space = batchSpaces([b, grown("2", "b1", 9, 20)], tables);
    expect([...space]).toEqual([["1", 32]]);
    expect(perSquareFoot([{ ...b, space: 32 }])).toEqual([{ key: "dry", name: "Flower, untrimmed", text: "50 g (1.76 oz) a square foot" }]);
  });
  it("only counts hash when the whole batch was washed", () => {
    const b = grown("1", "a1", 4, 20, 1600);
    const wash = (weightGrams: number, outGrams: number) => perSquareFoot([{ ...b, history: [...b.history, on("washed", 40, { aspect: "dried", weightGrams, outGrams })], space: 32 }]).find((x) => x.key === "washed")?.text;
    expect(wash(1580, 160)).toBe("5 g (0.18 oz) a square foot");
    expect(wash(100, 15)).toContain("no number");
    // Three batches washed together, logged on this one.
    expect(wash(5000, 500)).toContain("no number");
  });
  it("shares the table by plants, also with one cut days before or still growing", () => {
    const space = batchSpaces([grown("1", "a1", 4, 20), grown("2", "a2", 12, 17), grown("3", "a2", 0)], tables);
    expect(space.get("1")).toBe(8);
    expect(space.get("2")).toBe(24);
    expect(batchSpaces([grown("1", "a1", 4, 20), grown("3", "a2", 4)], tables).get("1")).toBe(16);
  });
  it("leaves out what was cut from the table a run ago", () => {
    expect(batchSpaces([grown("1", "a1", 4, 30), grown("2", "a2", 4, 5)], tables).get("1")).toBe(32);
  });
});

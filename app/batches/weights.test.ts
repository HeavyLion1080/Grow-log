import { describe, expect, test } from "vitest";
import type { EventType } from "@/db/event-types";
import type { WeighedAs } from "@/db/weighed-as";
import { batchWeights, formatGrams, formatOunces, parseWeight, readWeighedAs, typedOunces } from "./weights";

describe("parseWeight", () => {
  test("empty means no weight", () => {
    expect(parseWeight("  ")).toEqual({ grams: null });
  });

  test("takes whole grams and one decimal, with a point or a comma", () => {
    expect(parseWeight("452")).toEqual({ grams: 452 });
    expect(parseWeight(" 452.5 ")).toEqual({ grams: 452.5 });
    expect(parseWeight("452,5")).toEqual({ grams: 452.5 });
    expect(parseWeight("100000")).toEqual({ grams: 100000 });
  });

  test("refuses anything else", () => {
    for (const bad of ["0", "0.0", "-5", "45.25", "abc", "1e3", "100000.1", ".5", "5."]) {
      expect(parseWeight(bad).error).toBeDefined();
    }
  });
});

test("readWeighedAs: only a weighed harvest takes one, and needs one", () => {
  expect(readWeighedAs("harvested", 450, "fan_leaves_off")).toEqual({ weighedAs: "fan_leaves_off" });
  expect(readWeighedAs("harvested", 450, null).error).toBeDefined();
  expect(readWeighedAs("harvested", 450, "wet").error).toBeDefined();
  expect(readWeighedAs("harvested", null, "whole_plant")).toEqual({ weighedAs: null });
  expect(readWeighedAs("dry_done", 98, "whole_plant")).toEqual({ weighedAs: null });
});

test("formatGrams", () => {
  expect(formatGrams(452)).toBe("452 g (15.9 oz)");
  expect(formatGrams(1240.5)).toBe("1,240.5 g (43.8 oz)");
});

const e = (
  type: EventType,
  more: { weightGrams?: number; lossCount?: number; weighedAs?: WeighedAs } = {},
) => ({
  type,
  weightGrams: more.weightGrams ?? null,
  weighedAs: more.weighedAs ?? null,
  lossCount: more.lossCount ?? null,
});

describe("batchWeights", () => {
  test("nothing before harvest", () => {
    expect(batchWeights([e("cloned"), e("flipped")], 1)).toEqual({
      wet: undefined,
      dry: undefined,
      dryShare: undefined,
    });
  });

  test("one plant: wet, dry and how much was left once dry", () => {
    const w = batchWeights(
      [e("cloned"), e("harvested", { weightGrams: 450 }), e("dry_done", { weightGrams: 99 })],
      1,
    );
    expect(w.wet).toEqual({
      grams: 450,
      events: 1,
      weighed: 1,
      plants: 1,
      perPlant: undefined,
      weighedAs: [],
    });
    expect(w.dry?.grams).toBe(99);
    expect(w.dryShare).toBe(22);
  });

  test("counts plants left at harvest, so a loss in the dry doesn't change the wet average", () => {
    const w = batchWeights(
      [
        e("cloned"),
        e("loss", { lossCount: 1 }),
        e("harvested", { weightGrams: 1000 }),
        e("loss", { lossCount: 1 }),
        e("dry_done", { weightGrams: 150 }),
      ],
      5,
    );
    expect(w.wet?.plants).toBe(4);
    expect(w.wet?.perPlant).toBe(250);
    expect(w.dry?.plants).toBe(3);
    expect(w.dry?.perPlant).toBe(50);
    // Not the same plants, so no share.
    expect(w.dryShare).toBeUndefined();
  });

  test("adds up several harvests, in tenths", () => {
    const w = batchWeights(
      [e("harvested", { weightGrams: 0.1 }), e("harvested", { weightGrams: 0.2 })],
      2,
    );
    expect(w.wet).toMatchObject({ grams: 0.3, events: 2, weighed: 2, plants: 2, perPlant: 0.2 });
  });

  test("a harvest without a weight leaves out the average and the share", () => {
    const w = batchWeights(
      [
        e("harvested", { weightGrams: 300 }),
        e("harvested"),
        e("dry_done", { weightGrams: 80 }),
      ],
      2,
    );
    expect(w.wet).toMatchObject({ grams: 300, events: 2, weighed: 1, plants: 2, perPlant: undefined });
    expect(w.dryShare).toBeUndefined();
  });

  test("lists each way the harvests were weighed once", () => {
    const w = batchWeights(
      [
        e("harvested", { weightGrams: 300, weighedAs: "whole_plant" }),
        e("harvested", { weightGrams: 200, weighedAs: "buds_only" }),
        e("harvested", { weightGrams: 100, weighedAs: "whole_plant" }),
      ],
      1,
    );
    expect(w.wet?.weighedAs).toEqual(["whole_plant", "buds_only"]);
  });
});

test("formatOunces (T83)", () => {
  expect(formatOunces(3.5)).toBe("0.12 oz");
  expect(formatOunces(28.35)).toBe("1 oz");
  expect(formatOunces(452.5)).toBe("16 oz");
  // 9.997 oz rounds to 10, not "10.00".
  expect(formatOunces(283.4)).toBe("10 oz");
  expect(formatOunces(2000)).toBe("70.5 oz");
  expect(formatOunces(45359.2)).toBe("1,600 oz");
  expect(formatOunces(0.1)).toBe("under 0.01 oz");
});

test("typedOunces shows a weight being typed, and nothing until it is one", () => {
  expect(typedOunces("452,5")).toBe("= 16 oz");
  expect(typedOunces("")).toBe("");
  expect(typedOunces("45.")).toBe("");
  expect(typedOunces("abc")).toBe("");
});

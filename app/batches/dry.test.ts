import { describe, expect, it } from "vitest";
import type { EventType } from "@/db/event-types";
import type { WeighedAs } from "@/db/weighed-as";
import { canBeSplit } from "./batch-status";
import {
  beforeHarvestError,
  dryTitle,
  finishedWeights,
  heavierWarning,
  judgedText,
  leftBehindError,
  passesWeightError,
  readDry,
  samplesOf,
  type DryFields,
} from "./dry";

const TZ = "America/New_York";
type E = DryFields & { weighedAs?: WeighedAs; lossCount?: number };
/** An event on this day of December 2026. */
const on = (type: EventType, day: number, more: E = {}) => ({
  id: `${type}-${day}-${more.detail ?? ""}`,
  type,
  occurredAt: new Date(Date.UTC(2026, 11, day, 12)),
  isEstimated: false,
  lossCount: null,
  weightGrams: null,
  ...more,
});
const read = (type: string, fields: Record<string, string>) => readDry(type, (name) => fields[name] ?? "");

describe("samples", () => {
  it("follows each one by name, and counts tops and lowers cut on different days as one dry", () => {
    const samples = samplesOf([
      on("harvested", 1),
      on("sample_weight", 1, { weightGrams: 120, detail: "Branch 1" }),
      on("sample_weight", 2, { weightGrams: 50 }),
      on("harvested", 8),
      on("sample_weight", 9, { weightGrams: 45.6, detail: "branch 1" }),
    ]);
    expect(samples.map((s) => [s.name, s.weights.map((w) => w.lost)])).toEqual([
      ["branch 1", [undefined, 62]],
      [undefined, [undefined]],
    ]);
  });

  it("starts over after the batch went back to flower", () => {
    const events = [on("harvested", 1), on("sample_weight", 2, { weightGrams: 100 }), on("flipped", 5), on("harvested", 20), on("sample_weight", 21, { weightGrams: 80 })];
    expect(samplesOf(events)).toMatchObject([{ weights: [{ grams: 80, lost: undefined }] }]);
  });
});

describe("finished weights", () => {
  const dried = [on("harvested", 1, { weightGrams: 500 }), on("dry_done", 10, { weightGrams: 120 })];

  it("adds up a trim over days, and shares only once it's finished", () => {
    const first = on("trimmed", 11, { weightGrams: 50.1, trimGrams: 10, aspect: "more" });
    expect(finishedWeights([...dried, first], 2).trimmed).toEqual({
      grams: 50.1, isDone: false, isComplete: false, sessions: 1, trim: 10, larf: undefined, ofDry: undefined, perPlant: undefined,
    });
    const last = on("trimmed", 12, { weightGrams: 40.2, larfGrams: 5 });
    expect(finishedWeights([...dried, first, last], 2).trimmed).toEqual({
      grams: 90.3, isDone: true, isComplete: true, sessions: 2, trim: 10, larf: 5, ofDry: 75, perPlant: 45.2,
    });
  });

  it("compares the cure only with a trim that was finished before it", () => {
    const trimmed = on("trimmed", 11, { weightGrams: 90 });
    const cured = on("cured", 25, { weightGrams: 85.5 });
    expect(finishedWeights([...dried, trimmed, cured], 1).cured).toEqual({ grams: 85.5, ofTrimmed: 95 });
    expect(finishedWeights([...dried, trimmed, cured, on("trimmed", 26, { weightGrams: 5 })], 1).cured?.ofTrimmed).toBeUndefined();
    expect(finishedWeights([...dried, trimmed, cured, on("cured", 40, { weightGrams: 84 })], 1).cured?.grams).toBe(84);
  });

  it("leaves out shares while lowers cut later aren't trimmed yet", () => {
    const trimmed = on("trimmed", 11, { weightGrams: 90 });
    const tops = [...dried, trimmed, on("cured", 25, { weightGrams: 85 })];
    const lowers = [...tops, on("harvested", 26, { weightGrams: 200 }), on("dry_done", 35, { weightGrams: 50 })];
    expect(finishedWeights(lowers, 2).trimmed).toMatchObject({ grams: 90, isDone: true, ofDry: undefined, perPlant: undefined });
    expect(finishedWeights(lowers, 2).cured?.ofTrimmed).toBeUndefined();
    expect(finishedWeights([...lowers, on("trimmed", 36, { weightGrams: 37.5 })], 2).trimmed).toMatchObject({ grams: 127.5, ofDry: 75, perPlant: 63.8 });
    // Dry done logged late, for the day it was trimmed.
    expect(finishedWeights([dried[0], trimmed, on("dry_done", 11, { weightGrams: 120 })], 1).trimmed?.ofDry).toBe(75);
  });

  it("leaves out the share of a dry weight that's only partly there", () => {
    const events = [...dried, on("dry_done", 11), on("trimmed", 12, { weightGrams: 90 })];
    expect(finishedWeights(events, 1).trimmed?.ofDry).toBeUndefined();
  });

  it("asks about a trim or cure heavier than what it came from", () => {
    expect(heavierWarning(dried, 1, "trimmed", { weightGrams: 100, trimGrams: 15, larfGrams: 5 })).toBeUndefined();
    expect(heavierWarning(dried, 1, "trimmed", { weightGrams: 100, trimGrams: 15, larfGrams: 5.1 })).toContain("more than the dry weight");
    const trimmed = [...dried, on("trimmed", 11, { weightGrams: 90 })];
    expect(heavierWarning(trimmed, 1, "trimmed", { weightGrams: 40 })).toContain("130 g");
    expect(heavierWarning(trimmed, 1, "cured", { weightGrams: 91 })).toContain("more than the trimmed weight");
    expect(heavierWarning(trimmed, 1, "cured", { weightGrams: 88 })).toBeUndefined();
  });
});

describe("only after a harvest", () => {
  const harvest = on("harvested", 5);
  const sample = on("sample_weight", 7, { weightGrams: 50 });

  it("refuses one before it, or without one", () => {
    expect(beforeHarvestError([on("flipped", 1)], "2026-12-07", TZ)).toContain("no harvest yet");
    expect(beforeHarvestError([harvest], "2026-12-04", TZ)).toContain("Dec 5, 2026");
    expect(beforeHarvestError([harvest], "2026-12-05", TZ)).toBeUndefined();
  });

  it("keeps the harvest it came from", () => {
    expect(leftBehindError([harvest, sample], harvest)).toContain("Undo that first");
    expect(leftBehindError([harvest, sample, on("dry_done", 9)], harvest)).toContain("Undo that first");
    const nextDay = { ...on("harvested", 8), occurredAt: new Date(sample.occurredAt.getTime() + 20 * 3_600_000) };
    expect(leftBehindError([harvest, sample, nextDay], harvest, TZ)).toContain("Undo that first");
    const second = on("harvested", 6);
    expect(leftBehindError([harvest, second, sample], harvest)).toBeUndefined();
    expect(leftBehindError([harvest, sample], sample)).toBeUndefined();
    expect(leftBehindError([harvest], harvest)).toBeUndefined();
  });

  it("keeps the harvest's date before it", () => {
    expect(passesWeightError([sample], "2026-12-08", TZ)).toContain("Dec 7, 2026");
    expect(passesWeightError([sample], "2026-12-07", TZ)).toBeUndefined();
    // The dry done after it can move, since the harvest is still before it.
    expect(passesWeightError([harvest, sample], "2026-12-12", TZ)).toBeUndefined();
  });

  it("a batch that grew on again needs its next harvest first (T254)", () => {
    const again = [harvest, sample, on("to_veg", 10), on("flipped", 20)];
    expect(beforeHarvestError(again, "2026-12-08", TZ)).toBeUndefined();
    expect(beforeHarvestError(again, "2026-12-22", TZ)).toContain("went back to growing");
    const second = on("harvested", 25);
    const cured = on("cured", 28, { weightGrams: 40 });
    expect(beforeHarvestError([...again, second], "2026-12-27", TZ)).toBeUndefined();
    expect(leftBehindError([...again, second, cured], second, TZ)).toContain("Undo that first");
    expect(leftBehindError([...again, second], second, TZ)).toBeUndefined();
    expect(passesWeightError([...again, cured], "2026-12-15", TZ)).toContain("Dec 28, 2026");
    expect(passesWeightError([...again, cured], "2026-12-26", TZ)).toBeUndefined();
  });

  it("can't be split, or each part would get the weight", () => {
    expect(canBeSplit([{ type: "trimmed" }])).toBe(false);
  });
});

describe("reading the forms", () => {
  it("reads how dry was judged, with a number only for a meter", () => {
    expect(read("dry_done", {})).toEqual({ value: { aspect: null, meterReading: null } });
    expect(read("dry_done", { judgedBy: "stem_snap", meterReading: "0.5" })).toEqual({ value: { aspect: "stem_snap", meterReading: null } });
    expect(read("dry_done", { judgedBy: "water_activity", meterReading: "0,583" })).toEqual({ value: { aspect: "water_activity", meterReading: 0.583 } });
    expect(read("dry_done", { judgedBy: "moisture_meter", meterReading: "" })).toEqual({ value: { aspect: "moisture_meter", meterReading: null } });
    for (const meterReading of ["58", "0", "abc", "-0.5", "."]) {
      expect(read("dry_done", { judgedBy: "water_activity", meterReading }).error, meterReading).toContain("between 0 and 1");
    }
    expect(read("dry_done", { judgedBy: "moisture_meter", meterReading: "101" }).error).toBeDefined();
    expect(read("dry_done", { judgedBy: "toString" }).error).toBeDefined();
  });

  it("needs a weight on the three, and reads the rest", () => {
    expect(read("cured", {}).error).toBeDefined();
    expect(read("trimmed", { dryWeight: "0" }).error).toBeDefined();
    expect(read("trimmed", { dryWeight: "90", trim: "x" }).error).toContain("Trim:");
    expect(read("trimmed", { dryWeight: "90,5", trim: "10", moreToTrim: "on" })).toEqual({
      value: { weightGrams: 90.5, trimGrams: 10, larfGrams: null, aspect: "more" },
    });
    expect(read("sample_weight", { dryWeight: "50", sample: "  Branch  1 " })).toEqual({ value: { weightGrams: 50, detail: "Branch 1" } });
    expect(read("note", { dryWeight: "50" })).toEqual({ value: {} });
  });
});

it("says what they are on the timeline", () => {
  expect(dryTitle(on("sample_weight", 1, { weightGrams: 50, detail: "Top" }))).toBe('Sample "Top", 50 g (1.76 oz)');
  expect(dryTitle(on("trimmed", 1, { weightGrams: 90, trimGrams: 10, aspect: "more" }))).toBe(
    "Trimmed flower, 90 g (3.17 oz), trim 10 g (0.35 oz), more to trim later",
  );
  expect(dryTitle(on("dry_done", 1, { weightGrams: 90 }))).toBeUndefined();
  expect(judgedText(on("dry_done", 1, { aspect: "water_activity", meterReading: 0.58 }))).toBe("Water activity 0.58");
  expect(judgedText(on("dry_done", 1, { aspect: "moisture_meter", meterReading: 11.5 }))).toBe("Moisture meter 11.5%");
  expect(judgedText(on("trimmed", 1, { aspect: "more" }))).toBeUndefined();
});

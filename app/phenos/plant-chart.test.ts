import { describe, expect, it } from "vitest";
import type { EventType } from "../../db/event-types";
import type { ProfileBatch, ProfileEvent } from "./pheno-profile";
import { type CornerCounts, readCorners } from "../../db/corners";
import { chartsOf, countsText, overall, ranked, rankScore, scoredCount } from "./plant-chart";

let next = 0;
const on = (type: EventType, day: number, more: Partial<ProfileEvent> = {}): ProfileEvent => ({
  id: `e${next++}`, type, occurredAt: new Date(Date.UTC(2026, 0, 1 + day, 12)), isEstimated: false, notes: null, lossCount: null, weightGrams: null,
  weighedAs: null, trimGrams: null, larfGrams: null, heightCm: null, aspect: null, detail: null, score: null, review: null, ...more,
});
const batch = (history: ProfileEvent[], more: Partial<ProfileBatch> = {}): ProfileBatch => ({
  id: `b${next++}`, startingPlantCount: 1, isAutoflower: false, isMother: false, history, ...more,
});
const rate = (aspect: ProfileEvent["aspect"], day: number, score: number, detail: string | null = null) => on("rating", day, { aspect, score, detail });
const flower = (...scores: ProfileEvent[]) => batch([on("flipped", 30), ...scores]);
const chartOf = (...batches: ProfileBatch[]) => chartsOf([batches], { isWetFine: true })[0];
const cut = (grams: number, weighedAs: ProfileEvent["weighedAs"] = "whole_plant") => on("harvested", 90, { weightGrams: grams, weighedAs });
const dry = (grams: number) => on("dry_done", 100, { weightGrams: grams });

describe("a plant's corners", () => {
  it("takes the last score of each, turns leafiness round, and leaves out what isn't scored", () => {
    const chart = chartOf(flower(rate("frost", 50, 4), rate("frost", 60, 7), rate("leafiness", 60, 3), rate("amber", 60, 20)));
    expect(chart.scores).toMatchObject({ frost: { score: 7 }, trim: { score: 8 } });
    expect(scoredCount(chart)).toBe(2);
    expect(overall(chart)).toBe(7.5);
    expect(overall(chartOf(batch([])))).toBeUndefined();
  });
  it("doesn't let a clone in veg speak for the buds", () => {
    const clone = batch([rate("terps", 200, 3, "Grass"), rate("leafiness", 200, 9), rate("vigor", 200, 6)]);
    const chart = chartOf(flower(rate("terps", 60, 9, "Gas")), clone);
    expect(chart.scores).toMatchObject({ terps: { score: 9 }, vigor: { score: 6 } });
    expect(chart.scores.trim).toBeUndefined();
    expect(chart.smells).toEqual(["Gas"]);
  });
  it("averages batches, but counts what a split shares once", () => {
    expect(chartOf(flower(rate("frost", 60, 9)), flower(rate("frost", 60, 4))).scores.frost).toEqual({ score: 6.5, from: "average of 2 batches" });
    const shared = [on("flipped", 30), rate("frost", 60, 9)];
    expect(chartOf(batch(shared), batch([...shared])).scores.frost?.from).toBeUndefined();
  });
  it("says the flower it was in then, also after a reveg, and none once it's cut", () => {
    const flip = (day: number, isEstimated = false) => on("flipped", day, { isEstimated });
    const again = batch([on("to_veg", 0), flip(10), on("to_veg", 80), flip(150, true), rate("frost", 179, 7)]);
    expect(chartOf(again).scores.frost?.flower).toEqual({ startedAt: new Date(Date.UTC(2026, 0, 151, 12)), isEstimated: true });
    expect(chartOf(batch([flip(10), cut(100), rate("terps", 95, 6)])).scores.terps?.flower).toBeUndefined();
    expect(chartOf(batch([on("to_veg", 0), flip(10), rate("terps", 60, 9), on("to_veg", 80), rate("terps", 100, 2)])).scores.terps?.score).toBe(9);
  });
  it("keeps the smell when a later score has none", () => {
    expect(chartOf(flower(rate("terps", 50, 6, "Gas"), rate("terps", 60, 8)))).toMatchObject({ smells: ["Gas"], scores: { terps: { score: 8 } } });
  });
  it("averages every smoke review", () => {
    const smoked = batch([on("smoke_review", 120, { review: { potency: 9 } }), on("smoke_review", 130, { review: { potency: 4, smoothness: 8 } })]);
    expect(chartOf(smoked).scores).toMatchObject({ potency: { score: 6.5 }, smoothness: { score: 8 } });
  });
});

describe("yield", () => {
  const yields = (group: ProfileBatch[], isWetFine = true) => chartsOf(group.map((b) => [b]), { isWetFine }).map((c) => c.scores.yield?.score);
  it("is against the best, per plant", () => {
    expect(yields([batch([cut(1000)]), batch([cut(1000)], { startingPlantCount: 2 })])).toEqual([10, 5]);
  });
  it("needs two to compare", () => {
    expect(yields([batch([cut(1000)]), batch([])])).toEqual([undefined, undefined]);
    expect(chartsOf([[batch([cut(1000)])]], { isWetFine: true })[0].yieldText).toContain("wet a plant (cut as whole plant)");
  });
  it("only compares one kind, cut the same way", () => {
    expect(yields([batch([cut(900)]), batch([cut(500, "buds_only")]), batch([cut(450)])])).toEqual([10, undefined, 5]);
    // Most of them are dry, so the wet one waits, and one of three doesn't switch them.
    expect(yields([batch([cut(900), dry(200)]), batch([cut(800), dry(100)]), batch([cut(1000)])])).toEqual([10, 5, undefined]);
    expect(yields([batch([cut(900), dry(200)]), batch([cut(800)]), batch([cut(1000)])])).toEqual([9, 8, 10]);
    expect(yields([batch([cut(900), dry(200)]), batch([cut(800), dry(100)])])).toEqual([10, 5]);
  });
  it("never uses wet weights outside a hunt", () => {
    expect(yields([batch([cut(900)]), batch([cut(800)]), batch([cut(900), dry(200)]), batch([cut(900), dry(100)])], false)).toEqual([undefined, undefined, 10, 5]);
  });
  it("doesn't compare dry weights when nothing says how they were cut", () => {
    const [chart] = chartsOf([[batch([on("harvested", 90), dry(300)])], [batch([on("harvested", 90), dry(100)])]], { isWetFine: true });
    expect(chart.scores.yield).toBeUndefined();
    expect(chart.yieldText).toContain("isn't noted");
  });
  it("divides wet by the plants that were cut", () => {
    const lost = batch([cut(1000), on("loss", 95, { lossCount: 1 }), dry(100)], { startingPlantCount: 2 });
    expect(yields([lost, batch([cut(1000)])])).toEqual([5, 10]);
  });
});

describe("ranking", () => {
  const plant = (name: string, scores: Record<string, number>, isMale = false) => ({
    name, isMale, chart: { smells: [], scores: Object.fromEntries(Object.entries(scores).map(([c, score]) => [c, { score }])) },
  });
  const all = { frost: 7, density: 7, stacking: 7, trim: 7 };
  const big = plant("Big", { ...all, yield: 10, terps: 3 });
  const loud = plant("Loud", { ...all, yield: 6, terps: 9 });
  const names = (by: Parameters<typeof ranked>[1], ...rows: (typeof big)[]) => ranked(rows, by).map(({ row, place }) => `${place ?? "-"} ${row.name}`);
  it("puts a big yielder with weak terps first on one and not the other", () => {
    expect(names("yield", loud, big)).toEqual(["1 Big", "2 Loud"]);
    expect(names("terps", big, loud)).toEqual(["1 Loud", "2 Big"]);
    expect(names("overall", big, loud)).toEqual(["1 Loud", "2 Big"]);
  });
  it("doesn't mark a plant down for what isn't scored", () => {
    expect(names("overall", plant("Smoked", { ...all, potency: 6 }), plant("Not yet", { ...all, vigor: 7 }))).toEqual(["1 Not yet", "2 Smoked"]);
    expect(names("potency", plant("Not yet", all), plant("Smoked", { potency: 1 }))).toEqual(["1 Smoked", "- Not yet"]);
  });
  it("ranks on overall from five corners, never a male, and ties share a place", () => {
    expect(rankScore(plant("Few", { frost: 10 }), "overall")).toBeUndefined();
    expect(names("vigor", plant("Male", { vigor: 10 }, true), plant("B", { vigor: 5 }), plant("A", { vigor: 5 }), plant("C", { vigor: 4 }))).toEqual(["1 A", "1 B", "3 C", "- Male"]);
  });
});

describe("what counts (T324)", () => {
  const chart = (counts?: CornerCounts) => chartsOf([[flower(rate("frost", 60, 10), rate("terps", 60, 4))]], { isWetFine: true, counts })[0];
  it("leaves a corner out of Overall, or counts it double", () => {
    expect([overall(chart()), overall(chart({ terps: 0 })), overall(chart({ frost: 2 }))]).toEqual([7, 10, 8]);
    expect([scoredCount(chart()), scoredCount(chart({ terps: 0 }))]).toEqual([2, 1]);
    expect(countsText({ terps: 0, frost: 2 })).toBe("Frost counts double. Left out: Terps.");
    expect(countsText({})).toBeUndefined();
  });
  it("ranks on fewer corners when fewer count", () => {
    const only: CornerCounts = { yield: 0, density: 0, stacking: 0, trim: 0, vigor: 0, smoothness: 0, potency: 0 };
    expect(rankScore({ name: "a", isMale: false, chart: chart(only) }, "overall")).toBe(7);
    expect(rankScore({ name: "a", isMale: false, chart: chart() }, "overall")).toBeUndefined();
  });
  it("refuses leaving everything out", () => {
    expect(readCorners(() => "0").error).toBeDefined();
    expect(readCorners((c) => (c === "frost" ? "2" : "1"))).toEqual({ counts: { frost: 2 } });
    expect(readCorners(() => "").error).toBeDefined();
  });
  it("ranks on grams for the space and for the days in flower, one kind of weight", () => {
    const grown = (grams: number, flip: number, space?: number, isEstimated = false) => [batch([on("flipped", flip, { isEstimated }), cut(900), dry(grams)], { space })];
    const charts = chartsOf([grown(100, 40, 4), grown(120, 10, 4), grown(90, 40, undefined, true)], { isWetFine: true });
    expect(charts.map((c) => c.rates?.space?.value)).toEqual([25, 30, undefined]);
    expect(charts.map((c) => c.rates?.day?.value)).toEqual([2, 1.5, undefined]);
  });
});

import { describe, expect, it } from "vitest";
import type { RatingAspect } from "../../db/see-and-do";
import {
  askedOf, type Draft, firstScored, isScored, readDraft, savedText, type ScorePlant, scoresOn, settled, startingScores, without,
} from "./score-walk";

const clock = { day: "2026-12-28", timeZone: "UTC" };
const at = (time: string) => new Date(`2026-12-28T${time}:00Z`);
const rating = (id: string, aspect: RatingAspect, score: number, more = {}) => ({
  id, batchId: "b", aspect, score, cloudyPercent: null, detail: null, occurredAt: at("12:00"), createdAt: at("12:00"), ...more,
});
const plant = (change: Partial<ScorePlant> = {}): ScorePlant => ({
  id: "b", name: "Runtz #1", label: "A", stage: "Flower", stageStartedAt: new Date("2026-12-01T12:00:00Z"), hasFlowered: true, ratings: [], ...change,
});

describe("what a plant is asked", () => {
  const onDay = (day: number) => ({ stage: "Flower" as const, stageStartedAt: new Date(Date.UTC(2026, 11, 29 - day, 12)) });
  it("follows the stage and the flower week", () => {
    expect(startingScores({ ...onDay(14), stage: "Veg" }, clock)).toEqual(["vigor"]);
    expect(startingScores({ ...onDay(15), stage: "Veg" }, clock)).toEqual(["vigor", "nodes", "branching"]);
    expect(startingScores(onDay(21), clock)).toEqual(["vigor"]);
    expect(startingScores(onDay(22), clock)).toEqual(["frost", "density", "stacking", "terps"]);
    expect(startingScores(onDay(36), clock)).toEqual(["leafiness", "frost", "density", "stacking", "terps"]);
    expect(startingScores({ stage: "Flower" }, clock)).toContain("frost");
  });
  it("never asks for buds before flower", () => {
    const veg = plant({ stage: "Veg", hasFlowered: false });
    expect(askedOf(veg, ["terps", "frost", "amber"], clock)).toEqual(["terps"]);
    expect(askedOf(veg, ["frost"], clock)).toEqual([]);
    expect(askedOf(plant(), ["terps", "frost"], clock)).toEqual(["frost", "terps"]);
  });
});

describe("what's scored", () => {
  it("only counts that day and what was asked", () => {
    const p = plant({ ratings: [rating("1", "frost", 6, { occurredAt: new Date("2026-12-27T12:00:00Z") }), rating("2", "vigor", 7)] });
    expect(isScored(p, ["frost"], clock)).toBe(false);
    expect(isScored(p, ["vigor"], clock)).toBe(true);
  });
  it("shows both scores of two phones, and changes the last", () => {
    const p = plant({ ratings: [rating("1", "frost", 6), rating("2", "frost", 8), rating("3", "amber", 15, { cloudyPercent: 75 })] });
    expect(savedText(p, "frost", clock)).toBe("Frost 6 and 8");
    expect(savedText(p, "amber", clock)).toBe("Trichomes 10/75/15");
    expect(savedText(p, "terps", clock)).toBeUndefined();
    expect(scoresOn(p, clock).get("frost")?.id).toBe("2");
  });
  it("lists the first ones in the order they were scored", () => {
    const p = (id: string, occurred: string, created: string) =>
      plant({ id, ratings: [rating(id, "frost", 5, { occurredAt: at(occurred), createdAt: at(created) })] });
    const plants = [p("c", "12:00", "15:02"), p("a", "12:00", "15:01"), p("d", "13:00", "13:00"), p("b", "11:00", "16:00"), plant({ id: "none" })];
    expect(firstScored(plants, clock)).toEqual(["b", "a", "c", "d"]);
    expect(firstScored(plants, clock, 2)).toEqual(["b", "a"]);
  });
});

describe("what's typed", () => {
  const terps = rating("t", "terps", 6, { detail: "Gas" });
  it("splits what's new from what changes, and leaves out the same number", () => {
    const draft: Draft = { typed: { frost: "7", terps: "6", vigor: "4" }, fixes: { terps, vigor: rating("v", "vigor", 5) } };
    expect(readDraft(draft)).toMatchObject({ fresh: { frost: "7" }, changed: [{ id: "v" }] });
  });
  it("keeps the smell when only the number changes, and the number when only the smell does", () => {
    expect(readDraft({ typed: { terps: "8" }, fixes: { terps } })).toMatchObject({ changed: [{ id: "t" }] });
    expect(readDraft({ typed: { smell: " " , terps: "6" }, fixes: { terps } })).toMatchObject({ changed: [] });
    expect(readDraft({ typed: { smell: "Citrus" }, fixes: { terps } })).toMatchObject({ changed: [{ id: "t" }] });
  });
  it("says what's wrong", () => {
    expect(readDraft({ typed: { notes: "Tall" }, fixes: {} }).error).toBe("Rate at least one thing.");
    expect(readDraft({ typed: { terps: "6", notes: "Again" }, fixes: { terps } }).error).toContain("No score changed");
    expect(readDraft({ typed: { smell: "Gas" }, fixes: {} }).error).toContain("Rate the terps too");
    expect(readDraft({ typed: { clear: "50", cloudy: "20", amber: "20" }, fixes: {} }).error).toContain("add up to 100");
  });
  it("drops what was saved, and the notes with the last of it", () => {
    const draft: Draft = { typed: { frost: "7", terps: "8", smell: "Gas", notes: "Tall" }, fixes: { terps }, error: "x" };
    expect(without(draft, ["terps"])).toEqual({ typed: { frost: "7", notes: "Tall" }, fixes: {} });
    expect(without(draft, ["terps", "frost"])).toBeUndefined();
  });
});

describe("settled", () => {
  const old = rating("old", "frost", 6);
  const draft: Draft = { typed: { frost: "8" }, fixes: { frost: old } };
  it("leaves it alone while the score is still there", () => {
    expect(settled(draft, plant({ ratings: [old] }), clock)).toEqual(draft);
  });
  it("is done if the lost save went through", () => {
    expect(settled(draft, plant({ ratings: [rating("new", "frost", 8)] }), clock)).toBeUndefined();
  });
  it("changes another phone's version, or is new if it was undone", () => {
    expect(settled(draft, plant({ ratings: [rating("new", "frost", 7)] }), clock)?.fixes.frost?.id).toBe("new");
    expect(settled(draft, plant(), clock)?.fixes).toEqual({});
  });
  it("never touches one that got no answer", () => {
    const sent: Draft = { ...draft, sent: [["type", "rating"]] };
    expect(settled(sent, plant(), clock)).toBe(sent);
  });
});

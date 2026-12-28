import { expect, it } from "vitest";
import { agoText, type Fill, lastFill, mixText } from "./fills";

const fill = (id: string, day: number, kind: Fill["kind"] = "fill"): Fill => ({
  id, reservoirId: "r", filledAt: new Date(Date.UTC(2026, 11, day, 18)), kind, gallons: null, recipeId: null, notes: null, phAdjuster: null, phMl: null, water: null,
});

it("finds the last full fill and the top-ups since", () => {
  const all = [fill("a", 1), fill("b", 5, "top_up"), fill("c", 10), fill("e", 14, "top_up"), fill("d", 12, "top_up")];
  const { fill: last, topUps } = lastFill(all);
  expect([last?.id, topUps.map((t) => t.id)]).toEqual(["c", ["e", "d"]]);
  expect(lastFill([all[1]])).toEqual({ topUps: [all[1]] });
  expect(lastFill([])).toEqual({ topUps: [] });
});

it("says how long ago and what went in", () => {
  expect(["2026-12-27", "2026-12-26", "2026-12-20"].map((d) => agoText(d, "2026-12-27"))).toEqual(["today", "1 day ago", "7 days ago"]);
  expect([mixText({ gallons: 50 }, "Bloom"), mixText({ gallons: null }, undefined)]).toEqual(["50 gallons · Bloom", ""]);
});

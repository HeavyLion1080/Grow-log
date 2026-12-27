import { describe, expect, it } from "vitest";
import type { HarvestBatch } from "./harvest-time";
import { freesSoon, soonText } from "./zone-soon";

const clock = { today: "2026-12-27", timeZone: "UTC" };
/** In flower for `day` days today, ready on day 60. */
const flower = (day: number, more: Partial<HarvestBatch> = {}): HarvestBatch => ({
  stage: "Flower",
  plantCount: 4,
  stageStartedAt: new Date(Date.parse("2026-12-27T12:00:00Z") - (day - 1) * 864e5),
  isStageStartEstimated: false,
  flowerTime: { min: 56, max: 60, isFromSeed: false },
  ...more,
});
const drying = flower(1, { stage: "Drying", flowerTime: undefined });
const text = (...zones: HarvestBatch[][]) => {
  const { harvests, drying } = soonText(freesSoon(zones, clock), clock.today);
  return [harvests, drying].filter(Boolean).join(", ");
};

describe("zones that free up soon (T177)", () => {
  it("counts drying zones, and harvests within 4 weeks by the last one's day", () => {
    expect(text([drying], [drying, drying])).toBe("2 more once dry and moved");
    // Day 32 today, so day 60 is exactly 28 days off.
    expect(text([flower(32)], [flower(50)], [drying])).toBe("2 more after harvests by Jan 24, 2027, 1 more once dry and moved");
    expect(text([flower(31)])).toBe("");
  });
  it("says a late harvest is due now", () => {
    expect(text([flower(70)])).toBe("1 more after a harvest due now");
  });
  it("counts a zone only if everything in it goes, and says nothing if a time isn't known", () => {
    expect(text([flower(50), flower(10)], [flower(50, { flowerTime: undefined })], [flower(50), { ...drying, stage: "Veg" }])).toBe("");
    expect(text([flower(50), drying])).toBe("1 more after a harvest by Jan 6, 2027");
  });
  it("is estimated if a counted harvest is", () => {
    expect(freesSoon([[flower(50, { isStageStartEstimated: true })]], clock).isEstimated).toBe(true);
    expect(freesSoon([[flower(10, { isStageStartEstimated: true })]], clock).isEstimated).toBe(false);
  });
  it("counts zones in flower with no expected harvest on their own", () => {
    expect(freesSoon([[flower(50, { flowerTime: undefined })], [flower(10)], [{ ...drying, stage: "Veg" }]], clock).unknown).toBe(1);
    // An autoflower with a time, but no known day it was sown.
    expect(freesSoon([[flower(50, { flowerTime: { min: 70, max: 80, isFromSeed: true } })]], clock).unknown).toBe(1);
  });
  it("says free instead of more after full", () => {
    expect(soonText(freesSoon([[drying]], clock), clock.today, true).drying).toBe("1 free once dry and moved");
  });
});

import { describe, expect, it } from "vitest";
import { expectedHarvest, harvestText, type HarvestBatch } from "./harvest-time";

const TZ = "America/New_York";
const noon = (day: string) => new Date(`${day}T12:00:00Z`);
const batch = (more: Partial<HarvestBatch> = {}): HarvestBatch => ({
  stage: "Flower", plantCount: 4, stageStartedAt: noon("2026-10-20"), isStageStartEstimated: false,
  flowerTime: { min: 56, max: 63, isFromSeed: false }, ...more,
});

describe("expectedHarvest", () => {
  it("counts the flip as flower day 1, over a clock change and into the new year", () => {
    expect(expectedHarvest(batch(), TZ)).toEqual({ from: "2026-12-14", to: "2026-12-21", isEstimated: false });
    expect(expectedHarvest(batch({ stageStartedAt: noon("2026-12-01") }), TZ)?.to).toBe("2027-02-01");
  });
  it("is a guess if the day it counts from is", () => {
    expect(expectedHarvest(batch({ isStageStartEstimated: true }), TZ)?.isEstimated).toBe(true);
  });
  it("counts an autoflower from the day it was sown", () => {
    const auto = batch({ flowerTime: { min: 75, max: 75, isFromSeed: true }, sown: { occurredAt: noon("2026-10-01"), isEstimated: true } });
    expect(expectedHarvest(auto, TZ)).toEqual({ from: "2026-12-14", to: "2026-12-14", isEstimated: true });
    expect(expectedHarvest({ ...auto, sown: undefined }, TZ)).toBeUndefined();
  });
  it("is nothing without a time, plants, a known flip or flowers", () => {
    for (const more of [{ flowerTime: undefined }, { plantCount: 0 }, { stageStartedAt: undefined }, { stage: "Veg" as const }]) {
      expect(expectedHarvest(batch(more), TZ)).toBeUndefined();
    }
  });
  it.each(["Pacific/Auckland", "Pacific/Honolulu", "Asia/Kolkata"])("works in %s", (tz) => {
    // Saved with the time on that device, not noon.
    const flip = new Date("2026-10-20T20:00:00Z");
    const local = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(flip);
    expect(expectedHarvest(batch({ stageStartedAt: flip, flowerTime: { min: 1, max: 1, isFromSeed: false } }), tz)?.from).toBe(local);
  });
});

describe("harvestText", () => {
  const e = { from: "2026-12-14", to: "2026-12-21" };
  it.each([
    ["2026-12-04", "Harvest expected Dec 14, 2026 to Dec 21, 2026 · 10 to 17 days left"],
    ["2026-12-14", "In its harvest window until Dec 21, 2026, check the trichomes"],
    ["2026-12-21", "Harvest expected today, check the trichomes"],
    ["2026-12-22", "Harvest was expected by Dec 21, 2026, 1 day ago, check the trichomes"],
  ])("on %s", (today, text) => expect(harvestText(e, { today })).toBe(text));
  it("says one day once", () => {
    expect(harvestText({ from: "2026-12-14", to: "2026-12-14" }, { today: "2026-12-13" })).toBe("Harvest expected Dec 14, 2026 · 1 day left");
  });
});

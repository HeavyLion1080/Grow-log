import { describe, expect, test } from "vitest";
import type { Stage } from "../batches/batch-status";
import { hasMotherOf, lastHarvestOf } from "./strain-facts";

const at = (day: number, hour = 12) => new Date(Date.UTC(2026, 10, day, hour));
const batch = (stage: Stage, more = {}) => ({
  stage,
  isMother: false,
  plantCount: 1,
  isSplitUndone: false,
  splitInto: undefined as unknown,
  history: [] as { type: string; occurredAt: Date; isEstimated: boolean }[],
  ...more,
});
const harvest = (day: number, isEstimated = false, hour = 12) => ({
  type: "harvested",
  occurredAt: at(day, hour),
  isEstimated,
});

describe("hasMotherOf (T166)", () => {
  test("any current batch tagged as a mother, whatever its stage or plants left (T170)", () => {
    expect(hasMotherOf([batch("Veg", { isMother: true })])).toBe(true);
    expect(hasMotherOf([batch("Clone", { isMother: true })])).toBe(true);
    expect(hasMotherOf([batch("Flower", { isMother: true })])).toBe(true);
    expect(hasMotherOf([batch("Veg", { isMother: true, plantCount: 0 })])).toBe(true);
  });

  test("not one archived, split or not tagged", () => {
    expect(hasMotherOf([batch("Archived", { isMother: true })])).toBe(false);
    expect(hasMotherOf([batch("Veg", { isMother: true, splitInto: [{}] })])).toBe(false);
    expect(hasMotherOf([batch("Veg")])).toBe(false);
  });
});

describe("lastHarvestOf (T166)", () => {
  test("the latest harvest, archived batches included, with its guess", () => {
    const last = lastHarvestOf([
      batch("Dried", { history: [harvest(3)] }),
      batch("Archived", { history: [harvest(1), harvest(20, true)] }),
    ]);
    expect(last).toEqual({ at: at(20).getTime(), isEstimated: true });
  });

  test("leaves out batches from an undone split, and is empty if never harvested", () => {
    expect(lastHarvestOf([batch("Dried", { isSplitUndone: true, history: [harvest(5)] })])).toBe(
      undefined,
    );
    expect(lastHarvestOf([batch("Veg")])).toBe(undefined);
  });

  test("on the same time, the one saved later", () => {
    const last = lastHarvestOf([batch("Dried", { history: [harvest(4, false), harvest(4, true)] })]);
    expect(last?.isEstimated).toBe(true);
  });
});

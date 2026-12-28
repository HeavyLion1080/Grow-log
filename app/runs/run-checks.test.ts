import { describe, expect, it } from "vitest";
import type { Stage } from "../batches/batch-status";
import { beforeStageError, flipCheck, flipsAtFirst, isFinished, runDateGroups, runNameError, undoSplitRuns, type RunDate } from "./run-checks";

const batch = (stage?: Stage, more = {}) => ({ stage, plantCount: 4, isAutoflower: false, isMother: false, ...more });

describe("flipCheck", () => {
  it("flips what isn't in flower yet", () => {
    for (const s of ["Seedling", "Clone", "Veg"] as Stage[]) expect(flipCheck(batch(s)), s).toBe("flip");
  });
  it("never flips twice", () => {
    for (const s of ["Flower", "Drying", "Dried"] as Stage[]) expect(flipCheck(batch(s)), s).toBe("already flipped");
  });
  it("leaves out autoflowers, empty and archived batches", () => {
    expect(flipCheck(batch("Veg", { isAutoflower: true }))).toBe("autoflower");
    expect(flipCheck(batch("Veg", { plantCount: 0 }))).toBe("no plants");
    expect(flipCheck(batch("Archived"))).toBe("archived");
  });
  it("only ticks plants in veg at first, not mothers", () => {
    expect(flipsAtFirst(batch("Veg"))).toBe(true);
    expect(flipsAtFirst(batch("Clone"))).toBe(false);
    expect(flipsAtFirst(batch("Veg", { isMother: true }))).toBe(false);
  });
});

describe("runDateGroups", () => {
  const date = (eventId: string, type: RunDate["type"], at: string, isEstimated = false): RunDate => ({
    eventId, batchId: `b-${eventId}`, type, occurredAt: new Date(at), isEstimated,
  });
  const ids = (dates: RunDate[], zone = "America/New_York") =>
    runDateGroups(dates, zone).map((g) => g.map((d) => d.eventId));

  it("groups by event and day, in grow order, exact dates first", () => {
    expect(
      ids([
        date("f1", "flipped", "2026-12-03T17:00:00Z", true),
        date("v", "to_veg", "2026-11-01T17:00:00Z"),
        date("f2", "flipped", "2026-12-03T19:00:00Z"),
        date("late", "flipped", "2026-12-05T17:00:00Z"),
      ]),
    ).toEqual([["v"], ["f2", "f1"], ["late"]]);
  });
  it("follows the device's day", () => {
    const two = [date("a", "flipped", "2026-12-03T23:00:00Z"), date("b", "flipped", "2026-12-04T03:00:00Z")];
    expect(ids(two)).toEqual([["a", "b"]]);
    expect(ids(two, "UTC")).toEqual([["a"], ["b"]]);
  });
  it("has an event from before a split once", () => {
    const flip = date("f", "flipped", "2026-12-03T17:00:00Z");
    expect(ids([flip, { ...flip }])).toEqual([["f"]]);
  });
});

it("is finished once nothing grows or dries, but not while it's empty", () => {
  expect(isFinished([])).toBe(false);
  expect(isFinished([{ stage: "Dried" }, { stage: "Archived" }])).toBe(true);
  expect(isFinished([{ stage: "Dried" }, { stage: "Drying" }])).toBe(false);
});

it("checks a name", () => {
  expect(runNameError("Winter 1")).toBeUndefined();
  expect(runNameError("")).toBeDefined();
  expect(runNameError("x".repeat(61))).toBeDefined();
});

it("says what started too late, and that a guess can be fixed", () => {
  expect(beforeStageError("Clone", "Dec 3, 2026", false)).toContain("it was only cloned on Dec 3, 2026");
  expect(beforeStageError("Veg", "Dec 3, 2026", true)).toMatch(/went to veg later than that.*only a guess/);
});

it("says when undoing a split changes a run (T238)", () => {
  const [one, two, none] = [{ runId: "1", runName: "Run 1" }, { runId: "2", runName: "Run 2" }, { runId: null, runName: null }];
  expect(undoSplitRuns(one, [{ label: "A", ...one }, { label: "B", ...one }])).toBeUndefined();
  expect(undoSplitRuns(none, [{ label: "A", ...none }])).toBeUndefined();
  expect(undoSplitRuns(one, [{ label: "A", ...one }, { label: "B", ...two }])).toBe('"B" is in Run 2 now. The plants go back to Run 1.');
  expect(undoSplitRuns(one, [{ label: "A", ...none }])).toBe('"A" is in no run now. The plants go back to Run 1.');
  expect(undoSplitRuns(none, [{ label: "A", ...two }])).toBe('"A" is in Run 2 now. The plants go back to being in no run.');
});

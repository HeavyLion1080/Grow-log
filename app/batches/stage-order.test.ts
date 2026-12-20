import { describe, expect, test } from "vitest";
import type { EventType } from "@/db/event-types";
import { dateFixBlocker, voidBlocker } from "./batch-status";
import { isLaterStep, orderWarning, stepBlocker, stepsFor } from "./stage-order";

/** The warning for a step logged after everything else on the batch. */
const warn = (step: Parameters<typeof orderWarning>[0], isAuto: boolean, logged: EventType[]) =>
  orderWarning(step, stepsFor(isAuto), logged, logged);

describe("autoflowers", () => {
  test("have flowering where other strains have the flip", () => {
    expect(stepsFor(true)).toEqual([
      "rooted",
      "to_veg",
      "flowering",
      "harvested",
      "dry_done",
      "archived",
    ]);
    expect(stepsFor(false)).toEqual(stepsFor(true).map((s) => (s === "flowering" ? "flipped" : s)));
  });

  test("veg to flower to harvest gives no warnings without a flip", () => {
    expect(warn("flowering", true, ["sown", "moved", "to_veg"])).toBeUndefined();
    expect(warn("harvested", true, ["sown", "moved", "to_veg", "flowering"])).toBeUndefined();
  });

  test("warnings name the step that's missing for that strain", () => {
    expect(warn("harvested", true, ["sown", "to_veg"])).toBe(
      "This batch hadn't started flowering by that date.",
    );
    expect(warn("harvested", false, ["sown", "to_veg"])).toBe(
      "This batch hadn't been flipped by that date.",
    );
    expect(warn("flowering", true, ["sown"])).toContain("hadn't gone to veg");
    expect(warn("to_veg", true, ["sown", "flowering"])).toContain("already started flowering");
  });

  test("each kind of strain refuses the other's step", () => {
    expect(stepBlocker("flipped", true)).toBeTruthy();
    expect(stepBlocker("flowering", false)).toBeTruthy();
    expect(stepBlocker("flowering", true)).toBeUndefined();
    expect(stepBlocker("flipped", false)).toBeUndefined();
    expect(stepBlocker("harvested", true)).toBeUndefined();
  });

  test("flowering sorts between veg and harvest on one day", () => {
    expect(isLaterStep("flowering", "to_veg")).toBe(true);
    expect(isLaterStep("harvested", "flowering")).toBe(true);
    expect(isLaterStep("to_veg", "flowering")).toBe(false);
  });

  test("flowering can be fixed after a split", () => {
    const active = [{ type: "flowering" as const }, { type: "split" as const }];
    expect(voidBlocker("flowering", active)).toBeUndefined();
    expect(dateFixBlocker("flowering", active)).toBeUndefined();
  });
});

describe("date fixes", () => {
  const fix = (step: Parameters<typeof orderWarning>[0], logged: EventType[], before: EventType[]) =>
    orderWarning(step, stepsFor(false), logged, before, { isDateFix: true });

  test("a clone with no rooted date isn't asked about rooting when its veg date changes", () => {
    expect(fix("to_veg", ["cloned", "moved"], ["cloned", "moved"])).toBeUndefined();
    // Logging a new to veg still asks.
    expect(warn("to_veg", false, ["cloned", "moved"])).toContain("hadn't rooted");
  });

  test("a rooted date that would come after the new date is still asked about", () => {
    expect(fix("to_veg", ["cloned", "rooted"], ["cloned"])).toContain("hadn't rooted");
  });

  test("a later stage before the new date is still asked about", () => {
    expect(fix("to_veg", ["cloned", "flipped"], ["cloned", "flipped"])).toContain("already been flipped");
  });
});

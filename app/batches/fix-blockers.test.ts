import { describe, expect, test } from "vitest";
import { fixBlocker } from "./fix-blockers";

describe("fixBlocker", () => {
  test("a watering's amount can be changed, a height's can't this way (T283)", () => {
    expect(fixBlocker("details", { type: "watered" })).toBeUndefined();
    expect(fixBlocker("details", { type: "height" })).toMatch(/no choice or number/);
  });

  test("an archived batch's harvest takes Wrong weight, also once undefined fields are dropped (T162)", () => {
    // As the browser gets it: weightFixBlocker was undefined on the server, so it's not there.
    const harvest = { type: "harvested" as const, voidBlocker: "archived", dateFixBlocker: "archived" };
    expect(fixBlocker("weight", harvest)).toBeUndefined();
    expect(fixBlocker("date", harvest)).toBe("archived");
    expect(fixBlocker("void", harvest)).toBe("archived");
  });

  test("a weight fix follows its own blocker, and only fits a harvest or dry done", () => {
    expect(fixBlocker("weight", { type: "dry_done", weightFixBlocker: "split" })).toBe("split");
    expect(fixBlocker("weight", { type: "moved" })).toMatch(/Only a harvest or dry done/);
  });

  test("Wrong tags only fits a note, also on an archived batch (T61)", () => {
    expect(fixBlocker("tags", { type: "note" })).toBeUndefined();
    expect(fixBlocker("tags", { type: "herm" })).toBe("Only a note has tags.");
  });

  test("Wrong notes works on any event, a split and an archive too (T163, T171)", () => {
    expect(fixBlocker("text", { type: "note" })).toBeUndefined();
    expect(fixBlocker("text", { type: "flipped", voidBlocker: "split" })).toBeUndefined();
    expect(fixBlocker("text", { type: "split", voidBlocker: "no" })).toBeUndefined();
    expect(fixBlocker("add", { type: "archived", voidBlocker: "no" })).toBeUndefined();
  });
});

import { expect, it } from "vitest";
import { matchAny, matchSpoken, type Target } from "./spoken";

const t = (batchId: string, strain: string, number: number, zone: string, more: Partial<Target> = {}): Target => ({ batchId, strain, number, zone, ...more });
const table = [
  t("wbc4", "Wild Berry Candies", 4, "A1"),
  t("wbc7", "Wild Berry Candies", 7, "A2"),
  t("wb4", "Wild Berry", 4, "A3"),
  t("rain", "Rainbow Belts", 2, "B1"),
];
const say = (text: string, targets = table) => matchSpoken(text, targets)?.batchId;

it("finds the plant from its strain, number and zone", () => {
  expect(say("Wild Berry Candies number 4, A1")).toBe("wbc4");
  expect(say("wildberry candies four a one")).toBe("wbc4");
  expect(say("Wild Berry Candies #7")).toBe("wbc7");
  expect(say("wild berry number for")).toBe("wb4");
  expect(say("Rainbow Belts")).toBe("rain");
  expect(say("B1")).toBe("rain");
});

it("never guesses", () => {
  // Two fit, nobody fits, a zone that doesn't go with it, a name that isn't here.
  for (const text of ["Wild Berry Candies", "number four", "Wild Berry Candies 5", "Wild Berry Candies 4 A2", "Wild Cherry Candies number 7", "", "um"]) {
    expect(say(text), text).toBeUndefined();
  }
});

it("tells plants of one batch apart by their ID, and zones that are only a number", () => {
  const some = [t("b", "Zkittlez", 1, "Zone 3", { plantId: "p", code: 12 }), t("b", "Zkittlez", 1, "Zone 3", { plantId: "q", code: 13 }), t("b", "Zkittlez", 1, "Zone 3"), t("c", "Zkittlez", 1, "Zone 4")];
  expect(matchSpoken("plant 12", some)?.plantId).toBe("p");
  expect(say("Zkittlez one", some)).toBeUndefined();
  expect(say("Zkittlez 1 zone 4", some)).toBe("c");
  // No plant said: the whole batch.
  expect(matchSpoken("Zkittlez 1 zone 3", some)).toEqual(some[2]);
});

it("uses the other ways a phone wrote it, unless they differ", () => {
  expect(matchAny(["wild barry candies 7", "Wild Berry Candies 7"], table)?.batchId).toBe("wbc7");
  expect(matchAny(["Wild Berry Candies 4", "Wild Berry Candies 7"], table)).toBeUndefined();
});

import { describe, expect, it } from "vitest";
import { SMOKE_ASPECTS } from "../../db/smoke-review";
import { canBeSplit } from "./batch-status";
import { leftBehindError, passesWeightError } from "./dry";
import { readSmoke, reviewTable, sameReview, smokeTitle } from "./smoke";

const TZ = "America/New_York";
const on = (type: "smoke_review" | "dry_done" | "harvested", day: number, more = {}) => ({
  id: `${type}${day}`, type, occurredAt: new Date(Date.UTC(2026, 11, day, 17)), isEstimated: false, notes: null, ...more,
});
const read = (fields: Record<string, string>) => readSmoke((name) => fields[name] ?? "");

describe("the form", () => {
  it("needs one score and takes any of them", () => {
    expect(read({ reviewer: "Sam" }).error).toBe("Rate at least one thing.");
    expect(read({ potency: "8", tastesLike: " gas,  citrus ", reviewer: "" }).value).toEqual({ review: { potency: 8 }, detail: "gas, citrus", reviewer: null });
    const all = Object.fromEntries(SMOKE_ASPECTS.map((a) => [a, "10"]));
    expect(Object.keys(read(all).value!.review)).toHaveLength(SMOKE_ASPECTS.length);
  });
  it.each(["0", "11", "7.5", "-1", "a", "1e1"])("refuses a potency of %s", (potency) => {
    expect(read({ potency }).error).toContain("Potency must be");
  });
  it("refuses names and tastes that are too long", () => {
    expect(read({ potency: "8", reviewer: "x".repeat(41) }).error).toContain("name");
    expect(read({ potency: "8", tastesLike: "x".repeat(61) }).error).toContain("tastes");
  });
});

it("says what was rated on the timeline, in the form's order", () => {
  expect(smokeTitle({ type: "smoke_review", review: { potency: 8, look: 7 }, reviewer: "Sam", detail: "gas" })).toBe("Smoke review by Sam: Look 7 · Potency 8 · tastes like gas");
  expect(smokeTitle({ type: "smoke_review", review: { ash: 8 } })).toBe("Smoke review: Ash 8");
  expect(smokeTitle({ type: "note" })).toBeUndefined();
});

it("compares two by what they say, not by the order the database keeps", () => {
  expect(sameReview({ review: { ash: 8, look: 7 } }, { review: { look: 7, ash: 8 }, reviewer: null, detail: null })).toBe(true);
  expect(sameReview({ review: { ash: 8 } }, { review: { ash: 8, look: 7 } })).toBe(false);
  expect(sameReview({ review: { ash: 8 }, reviewer: "Sam" }, { review: { ash: 8 }, reviewer: "Alex" })).toBe(false);
});

it("puts reviews next to each other, with the days since the dry before them", () => {
  const review = (day: number, scores: object, more = {}) => on("smoke_review", day, { review: scores, ...more });
  const { columns, rows } = reviewTable([review(3, { ash: 5 }), on("dry_done", 5), review(5, { potency: 8 }), on("dry_done", 9, { isEstimated: true }), review(19, { look: 7, potency: 6 })], TZ);
  expect(rows).toEqual(["look", "ash", "potency"]);
  expect(columns.map((c) => c.sinceDry)).toEqual([undefined, { days: 0, isEstimated: false }, { days: 10, isEstimated: true }]);
  expect(reviewTable([on("dry_done", 5)], TZ)).toEqual({ columns: [], rows: [] });
});

it("stays after the harvest, like a trimmed weight", () => {
  const [harvest, review] = [on("harvested", 1), on("smoke_review", 9)];
  expect(leftBehindError([harvest, review], harvest, TZ)).toContain("smoke review");
  expect(passesWeightError([review], "2026-12-10", TZ)).toContain("smoke review from Dec 9, 2026");
  expect(canBeSplit([review])).toBe(false);
});

import { describe, expect, it } from "vitest";
import { SMOKE_ASPECTS } from "../../db/smoke-review";
import { canBeSplit } from "./batch-status";
import { leftBehindError, passesWeightError } from "./dry";
import { bagAppeal, curedText, dryHints, readSmoke, reviewTable, sameReview, smokedOf, smokeTitle } from "./smoke";

const TZ = "America/New_York";
const on = (type: "smoke_review" | "dry_done" | "harvested", day: number, more = {}) => ({
  id: `${type}${day}`, type, occurredAt: new Date(Date.UTC(2026, 11, day, 17)), isEstimated: false, notes: null, ...more,
});
const read = (fields: Record<string, string | string[]>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) for (const v of [value].flat()) form.append(name, v);
  return readSmoke(form);
};

describe("the form", () => {
  it("needs one score and takes any of them", () => {
    expect(read({ reviewer: "Sam" }).error).toBe("Rate at least one thing from 1 to 10.");
    expect(read({ "smoke-breaks": "dust" }).error).toContain("at least one");
    expect(read({ potency: "8", tastesLike: " gas,  citrus ", reviewer: "" }).value).toEqual({ review: { potency: 8 }, detail: "gas, citrus", reviewer: null });
    const all = Object.fromEntries(SMOKE_ASPECTS.map((a) => [a, "10"]));
    expect(Object.keys(read(all).value!.review)).toHaveLength(SMOKE_ASPECTS.length);
  });
  it("takes every tick, in the list's order, and leaves out what's empty", () => {
    expect(read({ potency: "8", "smoke-breaks": "dust", "smoke-high": ["sleepy", "head"], "smoke-method": "", "smoke-aftertaste_like": " sweet " }).value!.review).toEqual({
      potency: 8, more: { breaks: "dust", high: ["head", "sleepy"], aftertaste_like: "sweet" },
    });
    expect(read({ potency: "8", "smoke-method": "" }).value!.review).toEqual({ potency: 8 });
    expect(read({ potency: "8", "smoke-breaks": "glass" }).error).toContain("from the list");
    expect(read({ potency: "8", "smoke-breaks": ["dust", "wet"] }).error).toContain("from the list");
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
  expect(smokeTitle({ type: "smoke_review", review: { ash: 8, more: { breaks: "nice", high: ["head"] } } })).toBe("Smoke review: How it burns 8 · breaks up nice");
  expect(smokeTitle({ type: "note" })).toBeUndefined();
});

it("compares two by what they say, not by the order the database keeps", () => {
  expect(sameReview({ review: { ash: 8, look: 7 } }, { review: { look: 7, ash: 8 }, reviewer: null, detail: null })).toBe(true);
  expect(sameReview({ review: { ash: 8 } }, { review: { ash: 8, look: 7 } })).toBe(false);
  expect(sameReview({ review: { ash: 8 }, reviewer: "Sam" }, { review: { ash: 8 }, reviewer: "Alex" })).toBe(false);
  const [dust, wet] = ["dust", "wet"].map((breaks) => ({ review: { ash: 8, more: { breaks } } }));
  expect(sameReview(dust, wet)).toBe(false);
  expect(sameReview(dust, { review: { ash: 8 } })).toBe(false);
  expect(sameReview(dust, structuredClone(dust))).toBe(true);
});

it("puts reviews next to each other, with the days since the dry before them", () => {
  const review = (day: number, scores: object, more = {}) => on("smoke_review", day, { review: scores, ...more });
  const { columns, rows } = reviewTable([review(3, { ash: 5 }), on("dry_done", 5), review(5, { potency: 8 }), on("dry_done", 9, { isEstimated: true }), review(19, { look: 7, potency: 6 })], TZ);
  expect(rows).toEqual([
    { key: "look", name: "Look", cells: [undefined, undefined, "7"] },
    { key: "ash", name: "How it burns", cells: ["5", undefined, undefined] },
    { key: "potency", name: "Potency", cells: [undefined, "8", "6"] },
  ]);
  expect(columns.map((c) => c.sinceDry)).toEqual([undefined, { days: 0, isEstimated: false }, { days: 10, isEstimated: true }]);
  expect(reviewTable([on("dry_done", 5)], TZ)).toEqual({ columns: [], rows: [] });
});

it("works out the bag appeal from two parts or more, and never counts a look twice", () => {
  expect(bagAppeal({ structure: 8, frost: 9, color: 6 })).toEqual({ score: 7.7, of: ["structure", "frost", "color"] });
  expect(bagAppeal({ structure: 8, look: 6 })?.score).toBe(7);
  expect(bagAppeal({ frost: 9 })).toBeUndefined();
});

it("says how long after the dry it was smoked (T261)", () => {
  const cured = (...days: number[]) => {
    const history = [on("dry_done", 2), ...days.map((d) => on("smoke_review", d))];
    return curedText(history.slice(1).map((e) => smokedOf(e, history)), TZ);
  };
  expect(cured(8)).toBe("6 days after dry");
  expect(cured(3, 3)).toBe("1 day after dry");
  expect(cured(8, 30)).toBe("6 to 28 days after dry");
  expect(cured(1, 8)).toBe("6 days after dry, 1 from before dry done was logged");
  expect(cured(1)).toBe("smoked before dry done was logged");
  const guessed = on("dry_done", 2, { isEstimated: true });
  expect(curedText([smokedOf(on("smoke_review", 8), [guessed])], TZ)).toBe("about 6 days after dry");
  // 11 PM on the 7th in New York is the 8th in UTC.
  const late = on("smoke_review", 8, { occurredAt: new Date(Date.UTC(2026, 11, 8, 4)) });
  expect(curedText([smokedOf(late, [on("dry_done", 2)])], TZ)).toBe("5 days after dry");
});

describe("what it says about the dry", () => {
  const review = (day: number, more: object) => on("smoke_review", day, { review: { potency: 5, more } });
  const facts = (...events: Parameters<typeof dryHints>[0]) => dryHints(events, TZ).map((h) => h.fact);
  it("goes by the last review that says how it breaks", () => {
    expect(facts(on("dry_done", 1), review(5, { breaks: "wet" }), review(20, { high: ["head"] }))).toEqual(["Was still wet"]);
    expect(facts(on("dry_done", 1), review(5, { breaks: "wet" }), review(25, { breaks: "nice" }))).toEqual([]);
  });
  it("keeps the last off smells, with the days after dry", () => {
    expect(dryHints([on("dry_done", 1), review(5, { off_smells: ["hay", "musty"], breaks: "dust" })], TZ)).toMatchObject([
      { fact: "Turned to dust", sinceDry: { days: 4 } }, { fact: "Smelled like hay" }, { fact: "Smelled musty", why: "Check it for mold." },
    ]);
  });
  it("forgets an off smell once a later review says there's none (T261)", () => {
    expect(facts(on("dry_done", 1), review(5, { off_smells: ["hay"] }), review(20, { off_smells: ["none"] }))).toEqual([]);
    expect(read({ potency: "8", "smoke-off_smells": ["none"] }).value!.review.more).toEqual({ off_smells: ["none"] });
    expect(read({ potency: "8", "smoke-off_smells": ["none", "hay"] }).error).toContain("can't be None");
  });
  it("gives no advice before it's dry", () => {
    expect(dryHints([review(5, { breaks: "wet" })], TZ)[0].why).toBeUndefined();
  });
});

it("stays after the harvest, like a trimmed weight", () => {
  const [harvest, review] = [on("harvested", 1), on("smoke_review", 9)];
  expect(leftBehindError([harvest, review], harvest, TZ)).toContain("smoke review");
  expect(passesWeightError([review], "2026-12-10", TZ)).toContain("smoke review from Dec 9, 2026");
  expect(canBeSplit([review])).toBe(false);
});

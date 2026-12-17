import { describe, expect, test } from "vitest";
import { goesAlong, popFix, type PopStart } from "./seed-pop";
import { byName, shortList } from "./short-list";

const timeZone = "America/New_York";
const exact = (day: string) => ({ occurredAt: new Date(`${day}T12:00:00Z`), isEstimated: false });
const guess = (day: string) => ({ ...exact(day), isEstimated: true });

describe("goesAlong", () => {
  test("an exact date takes the same day and every guess along", () => {
    expect(goesAlong(exact("2026-12-01"), exact("2026-12-01"), timeZone)).toBe(true);
    expect(goesAlong(exact("2026-12-01"), guess("2026-12-01"), timeZone)).toBe(true);
    expect(goesAlong(exact("2026-12-01"), guess("2026-11-20"), timeZone)).toBe(true);
  });

  test("an exact date on another day stays", () => {
    expect(goesAlong(exact("2026-12-01"), exact("2026-12-03"), timeZone)).toBe(false);
  });

  test("a guess never takes an exact date along, not even on the same day", () => {
    expect(goesAlong(guess("2026-12-01"), exact("2026-12-01"), timeZone)).toBe(false);
    expect(goesAlong(guess("2026-12-01"), guess("2026-11-20"), timeZone)).toBe(true);
  });

  test("the day is the grower's, not UTC", () => {
    // 11 PM on Dec 1 in New York is already Dec 2 in UTC.
    const lateEvening = { occurredAt: new Date("2026-12-02T04:00:00Z"), isEstimated: false };
    expect(goesAlong(exact("2026-12-01"), lateEvening, timeZone)).toBe(true);
    expect(goesAlong(exact("2026-12-02"), lateEvening, timeZone)).toBe(false);
  });
});

describe("popFix", () => {
  const pop = (...starts: ReturnType<typeof exact>[]): PopStart[] =>
    starts.map((s, i) => ({ ...s, batchId: `b${i + 1}`, strainId: "s1", phenoNumber: i + 4 }));

  test("counts what changes and what stays", () => {
    const starts = pop(
      exact("2026-12-01"),
      exact("2026-12-01"),
      exact("2026-12-03"),
      guess("2026-11-20"),
    );
    expect(popFix(starts, "b1", timeZone)).toEqual({
      count: 3,
      total: 4,
      range: { first: 4, last: 7 },
      staying: 1,
      otherGuesses: 1,
    });
  });

  test("no range once a batch was changed to another pheno or strain", () => {
    const starts = pop(exact("2026-12-01"), exact("2026-12-01"), exact("2026-12-01"));
    const change = (more: Partial<PopStart>) =>
      popFix([starts[0], { ...starts[1], ...more }, starts[2]], "b1", timeZone);
    expect(change({})?.range).toEqual({ first: 4, last: 6 });
    expect(change({ phenoNumber: 45 })?.range).toBeUndefined();
    expect(change({ phenoNumber: 4 })?.range).toBeUndefined();
    expect(change({ strainId: "s2" })?.range).toBeUndefined();
  });

  test("nothing to offer if no other batch goes along", () => {
    expect(popFix(pop(exact("2026-12-01")), "b1", timeZone)).toBeUndefined();
    expect(
      popFix(pop(exact("2026-12-01"), exact("2026-12-03")), "b1", timeZone),
    ).toBeUndefined();
    expect(popFix([], "b1", timeZone)).toBeUndefined();
  });
});

describe("shortList", () => {
  const items = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

  test("30 names show 5 and hide 25", () => {
    expect(shortList(items(30)).shown).toEqual([1, 2, 3, 4, 5]);
    expect(shortList(items(30)).hidden).toHaveLength(25);
  });

  test("never hides just one", () => {
    expect(shortList(items(5)).hidden).toEqual([]);
    expect(shortList(items(6)).hidden).toEqual([]);
    expect(shortList(items(7)).hidden).toEqual([6, 7]);
  });

  test("names sort by number", () => {
    const names = ["Gelato #10", "Gelato #2", "Gelato #1"].map((name) => ({ name }));
    expect(names.sort(byName).map((n) => n.name)).toEqual(["Gelato #1", "Gelato #2", "Gelato #10"]);
  });
});

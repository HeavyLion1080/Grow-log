import { describe, expect, it } from "vitest";
import { NO_TIME, readFlowerTime, timeOf, timeText, toColumns, typedTime } from "./flower-time";

const read = (typed: string, isAuto = false) => {
  const r = readFlowerTime(typed, isAuto);
  return r.error !== undefined ? r.error : r.time && [r.time.min, r.time.max];
};

describe("readFlowerTime", () => {
  it.each([
    ["53", [53, 53]], ["53 days", [53, 53]], ["8", [56, 56]], ["8 weeks", [56, 56]], ["8 to 9 weeks", [56, 63]],
    ["8-9 wk", [56, 63]], ["8–9w", [56, 63]], ["56-63", [56, 63]], [" 56 to 63 d ", [56, 63]], ["8.5 weeks", [60, 60]],
    ["8,5-9", [60, 63]], ["18-22 days", "It has to be from 20 to 300 days."], ["", null],
  ])("reads %j", (typed, expected) => expect(read(typed)).toEqual(expected));
  it.each(["about 8", "8 months", "8 to", "-8", "1e2", "8 weeks 3 days"])("refuses %j", (typed) =>
    expect(read(typed)).toContain("e.g. 53"));
  it("asks for the unit when it can't tell", () => expect(read("18-22")).toBe('Add days or weeks to "18-22".'));
  it("refuses the wrong way round, half days and what no plant takes", () => {
    expect(read("9-8 weeks")).toContain("lower");
    expect(read("53.5")).toContain("whole");
    expect(read("60 weeks")).toContain("300");
    expect(read("0")).toContain("20");
  });
});

it("comes back as it was typed", () => {
  for (const typed of ["8 weeks", "8 to 9 weeks", "53 days", "56 to 60 days"]) {
    const r = readFlowerTime(typed, false);
    expect(r.error === undefined && r.time && typedTime(r.time)).toBe(typed);
  }
});

it("says which day that is", () => {
  expect(timeText({ min: 56, max: 63, isFromSeed: false })).toBe("flower day 56 to 63 (8 to 9 weeks)");
  expect(timeText({ min: 75, max: 75, isFromSeed: true })).toBe("day 75 since sown");
});

it("never counts from something else after the strain changed kind", () => {
  const saved = toColumns({ min: 56, max: 63, isFromSeed: false });
  expect(timeOf(saved, false)).toEqual({ min: 56, max: 63, isFromSeed: false });
  expect(timeOf(saved, true)).toBeUndefined();
  expect(timeOf(NO_TIME, false)).toBeUndefined();
});

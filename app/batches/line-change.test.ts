import { describe, expect, it } from "vitest";
import { lineChange, withLineChange } from "./line-change";

describe("lineChange", () => {
  it("finds the lines that were replaced or taken off", () => {
    expect(lineChange("Topped\nDec 24: Fed cal-mgg\nLooks good", "Topped\nDec 24: Fed cal-mag\nLooks good")).toEqual({ from: ["Dec 24: Fed cal-mgg"], to: ["Dec 24: Fed cal-mag"] });
    expect(lineChange("a\nb\nc", "a\nc")).toEqual({ from: ["b"], to: [] });
    expect(lineChange("typo", "")).toEqual({ from: ["typo"], to: [] });
  });
  it("is nothing if the text had the line twice and only one changed", () => {
    expect(lineChange("a\na", "a")).toBeUndefined();
    expect(lineChange("a\nb\na", "x\nb\na")).toBeUndefined();
  });
  it("is nothing if lines were only added, or only spaces and line breaks differ", () => {
    expect(lineChange("a", "a\nb")).toBeUndefined();
    expect(lineChange("", "a")).toBeUndefined();
    expect(lineChange("a\r\nb ", "a\nb")).toBeUndefined();
  });
});

describe("withLineChange", () => {
  const change = { from: ["cal-mgg"], to: ["cal-mag"] };
  it("keeps the other lines", () => {
    expect(withLineChange("own\r\ncal-mgg\r\nmore", change)).toBe("own\ncal-mag\nmore");
    expect(withLineChange("cal-mgg", { from: ["cal-mgg"], to: [] })).toBe("");
  });
  it("leaves a text alone that doesn't have the line, only has it inside another, or has it twice", () => {
    expect(withLineChange("own", change)).toBeUndefined();
    expect(withLineChange("fed cal-mgg", change)).toBeUndefined();
    expect(withLineChange("cal-mgg\ncal-mgg", change)).toBeUndefined();
  });
});

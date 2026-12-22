import { describe, expect, test } from "vitest";
import { stillTyped } from "./typed-forms";

const box = (value: string, defaultValue = "") => ({ value, defaultValue });
const form = (isConnected: boolean, ...elements: object[]) => ({ isConnected, elements });

describe("forms that hold typing (T156)", () => {
  test("a half-typed weight still counts", () => {
    const row = form(true, box("45"), { type: "submit", value: "", defaultValue: "" });
    expect(stillTyped([row])).toEqual([row]);
  });

  test("a form that closed, or a weighing screen row that was weighed, doesn't", () => {
    expect(stillTyped([form(false, box("452.5"))])).toEqual([]);
  });

  test("a box typed in and cleared again doesn't, nor one back to the weight it started with", () => {
    expect(stillTyped([form(true, box(""))])).toEqual([]);
    expect(stillTyped([form(true, box("452.5", "452.5"))])).toEqual([]);
  });

  test("ticks, radios and lists count when they differ from how they were drawn", () => {
    expect(stillTyped([form(true, { type: "checkbox", checked: true, defaultChecked: false })])).toHaveLength(1);
    expect(stillTyped([form(true, { type: "radio", checked: false, defaultChecked: false })])).toEqual([]);
    const options = [
      { selected: false, defaultSelected: true },
      { selected: true, defaultSelected: false },
    ];
    expect(stillTyped([form(true, { options })])).toHaveLength(1);
    const asDrawn = options.map((o) => ({ ...o, selected: o.defaultSelected }));
    expect(stillTyped([form(true, { options: asDrawn })])).toEqual([]);
  });
});

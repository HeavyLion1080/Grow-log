import { describe, expect, it } from "vitest";
import { humidityAdvice, jarsOf, jarTitle, onlyShown, readJar, readJars, strandedJarError, unfilledError, type JarFields } from "./jars";

const form = (fields: Record<string, string | string[]>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) for (const v of [value].flat()) data.append(name, v);
  return data;
};
const none = { detail: null, meterReading: null, weightGrams: null };
const jar = (day: number, fields: Partial<JarFields>) => ({
  type: "jar" as const, occurredAt: new Date(Date.UTC(2026, 11, day, 12)), isEstimated: false, ...none, ...fields,
});

it("says what was done", () => {
  expect(jarTitle(jar(1, { aspect: "filled", detail: "1", weightGrams: 112 }))).toBe('Jar "1", filled, 112 g (3.95 oz)');
  expect(jarTitle(jar(1, { aspect: "checked", detail: "1", meterReading: 63 }))).toBe('Jar "1", checked, 63%');
  expect(jarTitle(jar(1, { aspect: "opened" }))).toBe("Every jar, opened");
  expect(jarTitle({ type: "note" })).toBeUndefined();
});

describe("a batch's jars", () => {
  it("keeps each one's own humidity, in number order", () => {
    const jars = jarsOf([
      jar(1, { aspect: "filled", detail: "10" }), jar(1, { aspect: "filled", detail: "Bag a", weightGrams: 50 }), jar(1, { aspect: "filled", detail: "2" }),
      jar(3, { aspect: "opened" }), jar(3, { aspect: "checked", detail: "2", meterReading: 66 }), jar(4, { aspect: "opened", detail: "BAG A", meterReading: 60 }),
    ]);
    expect(jars.map((j) => [j.name, j.opened.length, j.readings.map((r) => r.humidity)])).toEqual([["2", 1, [66]], ["10", 1, []], ["Bag a", 2, [60]]]);
  });
  it("starts over when it's refilled", () => {
    const [one] = jarsOf([jar(1, { aspect: "filled", detail: "1" }), jar(2, { aspect: "opened", detail: "1", meterReading: 72 }), jar(3, { aspect: "filled", detail: "1" })]);
    expect(one).toMatchObject({ readings: [], opened: [] });
  });
  it("leaves out jars from before it went back to flower, and doesn't open one filled later", () => {
    const flip = { type: "flipped" as const, occurredAt: new Date(Date.UTC(2026, 11, 5)), isEstimated: false };
    expect(jarsOf([jar(1, { aspect: "filled", detail: "1" }), flip])).toEqual([]);
    const jars = jarsOf([jar(1, { aspect: "filled", detail: "1" }), jar(2, { aspect: "opened" }), jar(3, { aspect: "filled", detail: "2" })]);
    expect(jars.map((j) => j.opened.length)).toEqual([1, 0]);
  });
});

it("only says something outside 55 to 65", () => {
  expect([54.9, 55, 65, 65.1, 70, 70.1].map((h) => humidityAdvice(h)?.slice(0, 7))).toEqual(["Getting", undefined, undefined, "A bit w", "A bit w", "Too wet"]);
});

describe("what's typed", () => {
  it("makes opening all of them one entry, with each humidity next to it", () => {
    expect(readJars(form({ jarAction: "opened", jar: ["1", "2"], jarHumidity: ["66", ""], jarOpened: ["1", "2"] })).value).toEqual([
      { ...none, aspect: "opened" }, { ...none, aspect: "checked", detail: "1", meterReading: 66 },
    ]);
  });
  it("keeps a jar that stayed shut apart, and names the only one", () => {
    expect(readJars(form({ jarAction: "opened", jar: ["1", "2", "3"], jarHumidity: ["66", "60,5", ""], jarOpened: ["1"] })).value).toEqual([
      { ...none, aspect: "opened", detail: "1", meterReading: 66 }, { ...none, aspect: "checked", detail: "2", meterReading: 60.5 },
    ]);
    expect(readJars(form({ jarAction: "opened", jar: ["1"], jarHumidity: [""], jarOpened: ["1"] })).value).toEqual([{ ...none, aspect: "opened", detail: "1" }]);
  });
  it("needs something, and a percent", () => {
    expect(readJars(form({ jarAction: "opened", jar: ["1"], jarHumidity: [""] })).error).toBe("Tick the jars you opened.");
    expect(readJars(form({ jarAction: "checked", jar: ["1"], jarHumidity: [""] })).error).toContain("at least one jar");
    expect(readJars(form({ jarAction: "checked", jar: ["1"], jarHumidity: ["0.62"] })).error).toContain("from 1 to 100");
    expect(readJars(form({ jarAction: "filled", jarName: " " })).error).toContain("name or number");
    expect(readJars(form({ jarAction: "smoked" })).error).toBe("Pick what you did.");
  });
  it("always gives all four fields, so a fix empties what no longer fits", () => {
    expect(readJar(form({ jarAction: "opened", jarName: "", jarHumidity: "" })).value).toEqual({ ...none, aspect: "opened" });
    expect(readJar(form({ jarAction: "filled", jarName: "1", jarWeight: "" })).value).toEqual({ ...none, aspect: "filled", detail: "1" });
    expect(readJar(form({ jarAction: "opened", jarName: "", jarHumidity: "60" })).error).toContain("which jar");
  });
});

it("never leaves entries on a jar that wasn't filled", () => {
  const [fill, read] = [jar(3, { aspect: "filled", detail: "1" }), jar(4, { aspect: "checked", detail: "1", meterReading: 66 })];
  expect(strandedJarError([fill, read], "UTC")).toBeUndefined();
  expect(strandedJarError([read], "UTC")).toContain('Jar "1" was checked on Dec 4, 2026');
  expect(strandedJarError([jar(5, { aspect: "filled", detail: "1" }), read], "UTC")).toBeDefined();
  expect(strandedJarError([jar(3, { aspect: "filled", detail: "A1" }), read], "UTC")).toBeDefined();
  // Moved to the day of the reading: it's still that jar's.
  expect(jarsOf([read, jar(4, { aspect: "filled", detail: "1" })])[0]).toMatchObject({ readings: [{ humidity: 66 }], filled: {} });
});

it("only opens the jars the page showed", () => {
  const others = ["1", "2", "3"].map((detail) => jar(3, { aspect: "filled", detail }));
  const every: JarFields[] = [{ ...none, aspect: "opened" }];
  expect(onlyShown(every, ["1", "2"], others, "2026-12-04", "UTC").map((r) => r.detail)).toEqual(["1", "2"]);
  expect(onlyShown(every, ["1", "2", "3"], others, "2026-12-04", "UTC")).toBe(every);
});

it("only takes a jar that was filled by that day", () => {
  const others = [jar(3, { aspect: "filled", detail: "Bag" })];
  const opened = (detail: string | null) => [{ ...none, aspect: "opened" as const, detail }];
  expect(unfilledError(opened("bag"), others, "2026-12-03", "UTC")).toBeUndefined();
  expect(unfilledError(opened("bag"), others, "2026-12-02", "UTC")).toContain('Jar "bag"');
  expect(unfilledError(opened(null), others, "2026-12-02", "UTC")).toContain("No jar was filled");
  expect(unfilledError([{ ...none, aspect: "filled", detail: "2" }], [], "2026-12-02", "UTC")).toBeUndefined();
});

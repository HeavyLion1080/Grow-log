import { describe, expect, test } from "vitest";
import {
  eventTitle,
  isDue,
  openItems,
  readFixedDetails,
  readSeen,
  rootId,
  stillMatters,
  type SeenEvent,
} from "./follow-ups";

const get = (fields: Record<string, string>) => (name: string) => fields[name] ?? "";
const at = { occurredAt: new Date("2026-12-21T12:00:00Z"), isEstimated: false };
const topping = { ...at, id: "t2", type: "training", detail: "Topping" } satisfies SeenEvent & typeof at;

describe("openItems", () => {
  test("a training waits until its response, also once either was fixed", () => {
    // t1 was fixed to t2, and the response still points at t1.
    const replaces = new Map([["t1", null], ["t2", "t1"], ["r2", "r1"]]);
    expect(openItems([topping], replaces)).toMatchObject([{ eventId: "t2", kind: "training", name: "Topping" }]);
    const response = { ...at, id: "r2", type: "follow_up", score: 7, followsEventId: "t1" } as const;
    expect(openItems([topping, response], replaces)).toEqual([]);
    expect(rootId("t2", replaces)).toBe("t1");
  });

  test("a herm waits until it's dealt with, also after a fix, and a new one waits again (T295)", () => {
    const herm = { ...at, id: "h", type: "herm" } as const;
    const done = { ...at, id: "d", type: "follow_up", followsEventId: "old" } as const;
    expect(openItems([herm], new Map())).toMatchObject([{ kind: "problem", isHerm: true, name: "Herm" }]);
    expect(openItems([herm, done], new Map([["h", "old"]]))).toEqual([]);
    expect(openItems([herm, done, { ...herm, id: "h2" }], new Map([["h", "old"]]))).toMatchObject([{ eventId: "h2" }]);
    expect(eventTitle(done, herm)).toBe("Herm dealt with");
  });
  test("the same problem seen again joins the open one, and one answer clears it (T252)", () => {
    const thrips = (id: string, score: number | null, more = {}) => ({ ...at, id, type: "problem", aspect: "pest", detail: "Thrips", score, ...more }) as const;
    const done = (target: string) => ({ ...at, id: `done ${target}`, type: "follow_up", followsEventId: target }) as const;
    const first = { ...thrips("a", 1), occurredAt: new Date("2026-12-01T12:00:00Z") };
    expect(openItems([first, thrips("b", 3)], new Map())).toMatchObject([{ eventId: "b", how: "a lot, was a little", occurredAt: first.occurredAt }]);
    expect(openItems([first, thrips("b", null)], new Map())).toMatchObject([{ eventId: "b", how: "a little" }]);
    expect(openItems([thrips("a", null)], new Map())[0].how).toBeUndefined();
    expect(openItems([first, thrips("b", 3), done("b")], new Map())).toEqual([]);
    // Back again after it was cleared: a new one, that never says what the old one was.
    expect(openItems([first, done("a"), thrips("b", 2)], new Map())).toMatchObject([{ eventId: "b", how: "some" }]);
    // Another plant, or another pest, is its own.
    expect(openItems([first, thrips("b", 1, { plantCode: 7 }), thrips("c", 1, { detail: "Mites" })], new Map())).toHaveLength(3);
  });
  test("a ticked task only waits if it was a training, and other events never do", () => {
    const task = { ...at, id: "a", type: "task" } as const;
    const note = { ...at, id: "b", type: "note" } as const;
    expect(openItems([task, note], new Map())).toEqual([]);
    expect(openItems([{ ...task, detail: "Defoliation" }], new Map())).toHaveLength(1);
  });
});

test("a cut plant only waits for a disease, until it's dry", () => {
  expect(stillMatters({ aspect: undefined }, "Flower")).toBe(true);
  expect(stillMatters({ aspect: undefined }, "Drying")).toBe(false);
  expect(stillMatters({ aspect: "disease" }, "Drying")).toBe(true);
  expect(stillMatters({ aspect: "disease" }, "Dried")).toBe(false);
});

test("Home counts a training from 3 days after it, a problem at once", () => {
  const tz = "America/New_York";
  expect(isDue({ kind: "training", ...at }, "2026-12-23", tz)).toBe(false);
  expect(isDue({ kind: "training", ...at }, "2026-12-24", tz)).toBe(true);
  expect(isDue({ kind: "problem", ...at }, "2026-12-21", tz)).toBe(true);
});

test("eventTitle", () => {
  expect(eventTitle({ type: "rating", aspect: "amber", score: 0 })).toBe("Amber trichomes 0%");
  expect(eventTitle({ type: "rating", aspect: "amber", score: 15, cloudyPercent: 75 })).toBe("Trichomes: 10% clear, 75% cloudy, 15% amber");
  expect(eventTitle({ type: "rating", aspect: "amber", score: 0, cloudyPercent: 0 })).toBe("Trichomes: 100% clear, 0% cloudy, 0% amber");
  expect(eventTitle({ type: "rating", aspect: "terps", score: 9, detail: "Gas" })).toBe("Terps 9 of 10, smells like Gas");
  expect(eventTitle({ type: "problem", aspect: "pest", detail: "Thrips" })).toBe("Pest: Thrips");
  expect(eventTitle({ type: "follow_up", score: 7 }, topping)).toBe("Topping responded 7 of 10");
  expect(eventTitle({ type: "follow_up", score: null }, topping)).toBe("Topping: no response needed");
  expect(eventTitle({ type: "follow_up" }, { type: "problem", detail: "Thrips" })).toBe("Thrips cleared up");
  expect(eventTitle({ type: "herm" })).toBeUndefined();
});

describe("reading the forms", () => {
  test("one event for each thing that was rated", () => {
    expect(readSeen("rating", get({ vigor: "7", terps: "9", smell: " Gas " })).value).toEqual([
      { aspect: "vigor", score: 7, detail: null },
      { aspect: "terps", score: 9, detail: "Gas" },
    ]);
    expect(readSeen("rating", get({ density: "6", clear: "0", cloudy: "85", amber: "15" })).value).toEqual([
      { aspect: "density", score: 6, detail: null },
      { aspect: "amber", score: 15, cloudyPercent: 85, detail: null },
    ]);
    const bads: Record<string, string>[] = [{}, { vigor: "11" }, { vigor: "0" }, { vigor: "7.5" }, { amber: "15" }, { clear: "10", cloudy: "80" }, { clear: "10", cloudy: "80", amber: "11" }, { clear: "-1", cloudy: "90", amber: "11" }, { smell: "Gas" }];
    for (const bad of bads) {
      expect(readSeen("rating", get(bad)).error).toBeTruthy();
    }
  });

  test("only a trichome rating that never said more stays at amber alone", () => {
    const old = { type: "rating", aspect: "amber", score: 15, cloudyPercent: null } as const;
    expect(readFixedDetails(old, undefined, get({ amber: "12" })).value).toMatchObject({ score: 12, cloudyPercent: null });
    expect(readFixedDetails(old, undefined, get({ clear: "8", cloudy: "80", amber: "12" })).value).toMatchObject({ score: 12, cloudyPercent: 80 });
    expect(readFixedDetails(old, undefined, get({ cloudy: "80", amber: "12" })).error).toBeTruthy();
    expect(readFixedDetails({ ...old, cloudyPercent: 0 }, undefined, get({ amber: "12" })).error).toBeTruthy();
  });

  test("something typed by hand reads the same as what's on the list", () => {
    expect(readSeen("problem", get({ aspect: "pest", detail: "else", detailText: " spider  MITES " })).value).toEqual([
      { aspect: "pest", detail: "Spider mites", score: null, plantPart: null },
    ]);
    expect(readSeen("problem", get({ aspect: "herm", detail: "x" })).error).toBeTruthy();
    expect(readSeen("training", get({ detail: "else" })).error).toBeTruthy();
  });

  test("a fix keeps what the event is about, and dealt with has nothing to change", () => {
    const rating = { type: "rating", aspect: "vigor", score: 7 } as const;
    expect(readFixedDetails(rating, undefined, get({ vigor: "8" })).value).toEqual({ aspect: "vigor", score: 8, detail: null });
    expect(readFixedDetails(rating, undefined, get({ frost: "8" })).error).toBeTruthy();
    expect(readFixedDetails({ type: "follow_up", score: 7 }, "training", get({ response: "none" })).value?.score).toBeNull();
    expect(readFixedDetails({ type: "follow_up" }, "problem", get({ response: "7" })).error).toBeTruthy();
    expect(readFixedDetails({ type: "herm" }, undefined, get({})).error).toBeTruthy();
  });
});

test("a problem says how bad it is and where (T252)", () => {
  expect(eventTitle({ type: "problem", aspect: "pest", detail: "Thrips", score: 3, plantPart: "under" })).toBe("Pest: Thrips, a lot, under the leaves");
  const form = { aspect: "pest", detail: "Thrips", howBad: "2", plantPart: "buds" };
  expect(readSeen("problem", get(form)).value).toEqual([{ aspect: "pest", detail: "Thrips", score: 2, plantPart: "buds" }]);
  expect(readSeen("problem", get({ ...form, howBad: "", plantPart: "" })).value).toEqual([{ aspect: "pest", detail: "Thrips", score: null, plantPart: null }]);
  expect(readFixedDetails({ type: "problem", aspect: "pest", detail: "Thrips", score: 1 }, undefined, get({ detail: "Thrips", howBad: "3" })).value).toMatchObject({ score: 3, plantPart: null });
});

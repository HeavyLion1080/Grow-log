import { describe, expect, it } from "vitest";
import { arrivedOn, doneDay, dueOn, mixFor, newestRecipe, nextTurn, withNext, readProgram, sameMix, type Step } from "./programs";

const step = (position: number, days: number): Step => ({ id: `s${position}`, position, days, recipeId: null, name: `Step ${position}` });
const last = (turn: number, position: number, days: number, day: string) => ({ turn, stepId: `s${position}`, position, days, day });
const three = [step(0, 3), step(1, 2), step(2, 4)];

describe("nextTurn", () => {
  it("starts with the first step on the start day", () => {
    expect(nextTurn(three, "2026-12-20")).toEqual({ turn: 1, step: three[0], due: "2026-12-20", fits: true });
    expect(nextTurn([], "2026-12-20")).toBeUndefined();
  });

  it("counts from the day the last one was really done, across months", () => {
    expect(nextTurn(three, "2026-12-20", last(1, 0, 3, "2026-12-30"))).toEqual({ turn: 2, step: three[1], due: "2027-01-02", fits: true });
  });

  it("starts over after the last step", () => {
    expect(nextTurn(three, "2026-12-20", last(3, 2, 4, "2026-12-27"))).toEqual({ turn: 4, step: three[0], due: "2026-12-31", fits: true });
    expect(nextTurn([step(0, 7)], "2026-12-20", last(1, 0, 7, "2026-12-20"))?.due).toBe("2026-12-27");
  });

  it("goes on from the same place when the steps were changed", () => {
    // Water put in front of Grow (done) and Bloom: Bloom is still next, not Grow again.
    const water = { ...step(0, 1), id: "new" };
    const [grow, bloom] = [{ ...step(0, 5), position: 1 }, { ...step(1, 2), position: 2 }];
    expect(nextTurn([water, grow, bloom], "2026-12-20", last(1, 0, 3, "2026-12-20"))).toMatchObject({ step: { id: "s1" }, due: "2026-12-25" });
    // The one that was done was taken out: what moved into its place is next, after its old days.
    const moved = { ...step(2, 4), position: 1 };
    expect(nextTurn([step(0, 3), moved], "2026-12-20", last(2, 1, 2, "2026-12-20"))).toMatchObject({ step: { id: "s2" }, due: "2026-12-22" });
    expect(nextTurn([step(0, 3), step(1, 2)], "2026-12-20", last(3, 2, 4, "2026-12-20"))).toMatchObject({ step: { id: "s0" }, due: "2026-12-24" });
  });
});

describe("a chart by days of flower (T289)", () => {
  const veg = { ...step(0, 2), fromDay: 0, toDay: 0 };
  const early = { ...step(1, 3), fromDay: 1, toDay: 21 };
  const bloom = { ...step(2, 3), fromDay: 22, toDay: 49 };
  const water = step(3, 1);
  const on = (day: number, steps: Step[], from?: ReturnType<typeof last>) => nextTurn(steps, "2026-12-20", from, () => day);
  it("takes the step for that day, and the same one again until its days are over", () => {
    expect(on(0, [veg, early, bloom])?.step.id).toBe("s0");
    expect(on(30, [veg, early, bloom])?.step.id).toBe("s2");
    expect(on(33, [veg, early, bloom], last(1, 2, 3, "2026-12-20"))).toMatchObject({ turn: 2, step: { id: "s2" }, due: "2026-12-23", fits: true });
  });
  it("goes round with a step for any time", () => {
    expect(on(30, [veg, early, bloom, water], last(1, 2, 3, "2026-12-20"))?.step.id).toBe("s3");
    expect(on(30, [veg, early, bloom, water], last(2, 3, 1, "2026-12-20"))?.step.id).toBe("s2");
  });
  it("stays on the last week until harvest, and says so when nothing fits", () => {
    expect(on(60, [veg, early, bloom])).toMatchObject({ step: { id: "s2" }, fits: true });
    expect(on(5, [veg])?.fits).toBe(false);
    expect(on(0, [early, bloom])?.fits).toBe(false);
  });
});

it("goes by the day a watering was moved to (T300)", () => {
  const at = (day: string) => new Date(`${day}T12:00:00Z`);
  expect(doneDay("2026-12-20", undefined, undefined, "UTC")).toBe("2026-12-20");
  expect(doneDay("2026-12-20", [at("2026-12-18"), at("2026-12-19")], true, "UTC")).toBe("2026-12-19");
  // Only some of the batches were moved to an earlier day.
  expect(doneDay("2026-12-20", [at("2026-12-18")], false, "UTC")).toBe("2026-12-20");
});

describe("newestRecipe", () => {
  it("follows edits to the last version", () => {
    const all = [{ id: "a", replacesRecipeId: null }, { id: "c", replacesRecipeId: "b" }, { id: "b", replacesRecipeId: "a" }];
    expect([newestRecipe(all, "a")?.id, newestRecipe(all, "c")?.id, newestRecipe(all, "x")]).toEqual(["c", "c", undefined]);
  });
});

describe("arrivedOn", () => {
  const at = (day: string, zoneId: string) => ({ zoneId, occurredAt: new Date(`${day}T12:00:00Z`) });
  it("counts from when it came onto the table, not from a move between its zones", () => {
    const table = new Set(["a1", "a2"]);
    const moves = [at("2026-11-01", "a1"), at("2026-11-10", "b1"), at("2026-12-01", "a2"), at("2026-12-05", "a1")];
    expect(arrivedOn(moves, table)).toEqual(moves[2].occurredAt);
    expect(arrivedOn(moves.slice(0, 2), table)).toBeUndefined();
  });
});

describe("dueOn", () => {
  const next = { due: "2026-12-01" };
  const batch = (day: string) => ({ id: day, plantCount: 1, arrivedAt: new Date(`${day}T12:00:00Z`) });
  it("isn't late from before the plants came", () => {
    expect(dueOn({ next, batches: [] }, "UTC")).toBeUndefined();
    expect(dueOn({ next, batches: [batch("2026-12-24"), batch("2026-12-20")] }, "UTC")).toBe("2026-12-20");
    expect(dueOn({ next, batches: [batch("2026-12-24"), batch("2026-11-20")] }, "UTC")).toBe("2026-12-01");
  });
});

describe("withNext, by day of flower", () => {
  const program = (steps: Step[], flippedOn: string, more = {}) => withNext({
    id: "p", steps, startsOn: "2026-12-01", last: undefined, batches: [{ id: "b", plantCount: 1, stage: "Flower", stageStartedAt: new Date(`${flippedOn}T12:00:00Z`), arrivedAt: new Date("2026-11-01T12:00:00Z") }], ...more,
  } as never, { today: "2026-12-28", timeZone: "UTC" }).next.due;
  const weeks = [{ ...step(0, 3), fromDay: 1, toDay: 21 }, { ...step(1, 3), fromDay: 29, toDay: 49 }];
  it("starts a bloom chart that was put on in veg on the flip day", () => expect(program(weeks, "2026-12-28")).toBe("2026-12-28"));
  it("starts again on the first day after a gap in the chart", () => {
    // Flower day 29 today, last done on day 20.
    expect(program(weeks, "2026-11-30", { last: last(3, 0, 3, "2026-12-19") })).toBe("2026-12-28");
  });
  it("still says so when a feed is really late", () => {
    expect(program(weeks, "2026-12-10", { last: last(3, 0, 3, "2026-12-15") })).toBe("2026-12-18");
  });
});

describe("mixFor", () => {
  const batches = [{ stage: "Veg" as const, plantCount: 6 }, { stage: "Drying" as const, plantCount: 4 }];
  it("counts only what's growing there now", () => {
    expect(mixFor({ amount: 0.5, unit: "gal", measuredAs: "per_plant" }, batches)).toBe(3);
    expect(mixFor({ amount: 20, unit: "gal", measuredAs: "total" }, batches)).toBe(20);
    expect(mixFor(undefined, batches)).toBeUndefined();
  });
});

it("puts tables with the same step and amount together (T287)", () => {
  const due = (id: string, stepId: string, amount?: number) => ({ p: { id, next: { stepId }, amount: amount && { amount, unit: "gal", measuredAs: "per_plant" } } }) as never;
  const ids = (dues: never[]) => sameMix(dues).map((g) => g.map((d) => (d as { p: { id: string } }).p.id));
  expect(ids([due("a", "s1", 1), due("b", "s2", 1), due("c", "s1", 1), due("d", "s1", 0.5), due("e", "s3"), due("f", "s3")])).toEqual([["a", "c"], ["b"], ["d"], ["e", "f"]]);
});

describe("readProgram", () => {
  const read = (rows: { ids?: string[]; recipeIds: string[]; names: string[]; days: string[] }, name = "Sprays", kind = "pest") => readProgram({ name, kind }, { ids: [], ...rows });
  it("reads recipes and typed steps, and skips empty ones", () => {
    expect(read({ ids: ["", "", "s2"], recipeIds: ["r1", "", ""], names: ["", "", " Ladybugs "], days: ["3", "", "7"] })).toMatchObject({
      name: "Sprays",
      kind: "pest",
      steps: [
        { id: undefined, recipeId: "r1", name: null, days: 3 },
        { id: "s2", recipeId: null, name: "Ladybugs", days: 7 },
      ],
    });
  });
  it("reads days of flower and an amount for each step", () => {
    const more = { recipeIds: ["r1", ""], names: ["", "Water"], days: ["3", "1"], whens: ["flower", "veg"], fromDays: ["22", "9"], toDays: ["28", ""], amounts: ["0.5", ""], units: ["gal", "gal"], measuredAs: ["per_plant", "total"] };
    const { steps } = readProgram({ name: "x", kind: "feeding" }, { ids: [], ...more }) as { steps: object[] };
    expect(steps).toMatchObject([{ fromDay: 22, toDay: 28, amount: 0.5, unit: "gal" }, { fromDay: 0, toDay: 0, amount: null, unit: null }]);
    expect(readProgram({ name: "x", kind: "feeding" }, { ids: [], ...more, toDays: ["21", ""] }).error).toMatch(/Step 1: the days of flower/);
  });
  it("says what's wrong", () => {
    const one = { recipeIds: ["r1"], names: [""], days: ["3"] };
    expect(read(one, " ").error).toMatch(/name is required/);
    expect(read(one, "x", "water").error).toMatch(/Pick Feeding/);
    expect(read({ ...one, recipeIds: [""] }).error).toMatch(/at least one step/);
    for (const days of ["", "0", "2.5", "61", "x"]) expect(read({ ...one, days: [days] }).error).toMatch(/Step 1: days/);
  });
});

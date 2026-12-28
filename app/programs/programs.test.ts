import { describe, expect, it } from "vitest";
import { arrivedOn, dueOn, mixFor, newestRecipe, nextTurn, readProgram, sameMix, type Step } from "./programs";

const step = (position: number, days: number): Step => ({ id: `s${position}`, position, days, recipeId: null, name: `Step ${position}` });
const last = (turn: number, position: number, days: number, day: string) => ({ turn, stepId: `s${position}`, position, days, day });
const three = [step(0, 3), step(1, 2), step(2, 4)];

describe("nextTurn", () => {
  it("starts with the first step on the start day", () => {
    expect(nextTurn(three, "2026-12-20")).toEqual({ turn: 1, step: three[0], due: "2026-12-20" });
    expect(nextTurn([], "2026-12-20")).toBeUndefined();
  });

  it("counts from the day the last one was really done, across months", () => {
    expect(nextTurn(three, "2026-12-20", last(1, 0, 3, "2026-12-30"))).toEqual({ turn: 2, step: three[1], due: "2027-01-02" });
  });

  it("starts over after the last step", () => {
    expect(nextTurn(three, "2026-12-20", last(3, 2, 4, "2026-12-27"))).toEqual({ turn: 4, step: three[0], due: "2026-12-31" });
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
    expect(read({ ids: ["", "", "s2"], recipeIds: ["r1", "", ""], names: ["", "", " Ladybugs "], days: ["3", "", "7"] })).toEqual({
      name: "Sprays",
      kind: "pest",
      steps: [
        { id: undefined, recipeId: "r1", name: null, days: 3 },
        { id: "s2", recipeId: null, name: "Ladybugs", days: 7 },
      ],
    });
  });
  it("says what's wrong", () => {
    const one = { recipeIds: ["r1"], names: [""], days: ["3"] };
    expect(read(one, " ").error).toMatch(/name is required/);
    expect(read(one, "x", "water").error).toMatch(/Pick Feeding/);
    expect(read({ ...one, recipeIds: [""] }).error).toMatch(/at least one step/);
    for (const days of ["", "0", "2.5", "61", "x"]) expect(read({ ...one, days: [days] }).error).toMatch(/Step 1: days/);
  });
});

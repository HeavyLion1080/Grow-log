import { describe, expect, it } from "vitest";
import { isLetGo, phenoStatus, readDecisionChanges, readReason, tickedDecision } from "./pheno-status";

const id = "00000000-0000-4000-8000-000000000001";

describe("what a pheno is", () => {
  it("goes by the keeper tick first, then the last decision", () => {
    expect(phenoStatus(true, "dropped")).toBe("keeper");
    expect(phenoStatus(false, "candidate")).toBe("candidate");
    expect(phenoStatus(false, "dropped")).toBe("dropped");
    expect(phenoStatus(false, undefined)).toBe("undecided");
    // Unmarked by code from before T71, which saves no decision.
    expect(phenoStatus(false, "keeper")).toBe("undecided");
  });

  it("is let go of once dropped, or kept before and not now", () => {
    expect(isLetGo("dropped", { latest: "dropped", wasKeeper: false })).toBe(true);
    expect(isLetGo("undecided", { latest: "undecided", wasKeeper: true })).toBe(true);
    expect(isLetGo("candidate", { latest: "candidate", wasKeeper: true })).toBe(false);
    expect(isLetGo("undecided", undefined)).toBe(false);
  });
});

describe("the ticks on the Strains page", () => {
  it.each([
    ["undecided", true, false, "keeper"],
    ["undecided", false, true, "candidate"],
    ["undecided", false, false, undefined],
    ["dropped", false, false, undefined],
    ["dropped", false, true, "candidate"],
    ["candidate", true, true, "keeper"],
    ["candidate", true, false, "keeper"],
    ["candidate", false, true, undefined],
    ["candidate", false, false, "dropped"],
    ["keeper", false, true, "candidate"],
    ["keeper", true, true, undefined],
    ["keeper", false, false, "dropped"],
  ] as const)("%s, keeper %s, candidate %s: %s", (was, isKeeper, isCandidate, now) => {
    expect(tickedDecision(was, isKeeper, isCandidate, "dropped")).toBe(now);
  });

  it("doesn't drop one that was ticked by mistake", () => {
    expect(tickedDecision("keeper", false, false, "undecided")).toBe("undecided");
  });

  it("reads each change once", () => {
    expect(readDecisionChanges([`${id}:candidate:keeper`])).toEqual([{ id, was: "candidate", now: "keeper" }]);
    expect(readDecisionChanges([])).toEqual([]);
    for (const bad of ["x:keeper:dropped", `${id}:keeper`, `${id}:keeper:best`]) {
      expect(readDecisionChanges([bad]), bad).toBe("Unknown pheno.");
    }
    expect(readDecisionChanges([`${id}:keeper:dropped`, `${id}:keeper:candidate`])).toContain("once");
  });
});

it("reads a reason from the list or typed", () => {
  expect(readReason("dropped", "", "")).toEqual({ reason: null });
  expect(readReason("dropped", "else", " hermed ")).toEqual({ reason: "Hermed" });
  expect(readReason("keeper", "else", "Purple  buds")).toEqual({ reason: "Purple buds" });
  expect(readReason("dropped", "else", "x".repeat(61)).error).toBeDefined();
});

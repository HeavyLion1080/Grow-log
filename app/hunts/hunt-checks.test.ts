import { describe, expect, it } from "vitest";
import { backupsOf, type BackupBatch, huntNameError, lostBackup, MAX_HUNT_NAME, mixedStrainsQuestion } from "./hunt-checks";

const batch = (change: Partial<BackupBatch>): BackupBatch => ({
  id: "other",
  phenoId: "p1",
  stage: "Clone",
  plantCount: 2,
  isMother: false,
  isSplitUndone: false,
  ...change,
});
const isBackup = (change: Partial<BackupBatch>, inHunt: string[] = []) =>
  backupsOf({ id: "asked", phenoId: "p1" }, [batch(change)], new Set(inHunt)).length === 1;

describe("backupsOf", () => {
  it("counts clones, in the hunt or not", () => {
    expect(isBackup({})).toBe(true);
    expect(isBackup({}, ["other"])).toBe(true);
  });
  it("never counts the batch itself, unless it's a mother", () => {
    expect(isBackup({ id: "asked" })).toBe(false);
    expect(isBackup({ id: "asked", stage: "Veg" })).toBe(false);
    expect(isBackup({ id: "asked", stage: "Veg", isMother: true })).toBe(true);
  });
  it("counts veg outside the hunt, but in it only a mother", () => {
    expect(isBackup({ stage: "Veg" })).toBe(true);
    expect(isBackup({ stage: "Veg" }, ["other"])).toBe(false);
    expect(isBackup({ stage: "Veg", isMother: true }, ["other"])).toBe(true);
  });
  it("counts a seedling only if it's a mother", () => {
    expect(isBackup({ stage: "Seedling" })).toBe(false);
    expect(isBackup({ stage: "Seedling", isMother: true })).toBe(true);
  });
  it("never counts one in flower or past it, also a mother", () => {
    for (const stage of ["Flower", "Drying", "Dried", "Archived"] as const) {
      expect(isBackup({ stage, isMother: true })).toBe(false);
    }
  });
  it("never counts another pheno, no plants, a split original or an undone split", () => {
    expect(isBackup({ phenoId: "p2" })).toBe(false);
    expect(isBackup({ plantCount: 0 })).toBe(false);
    expect(isBackup({ splitInto: [] })).toBe(false);
    expect(isBackup({ isSplitUndone: true })).toBe(false);
  });
});

describe("lostBackup (T322)", () => {
  const isLost = (...others: Parameters<typeof lostBackup>[1]) => lostBackup({ id: "asked", phenoId: "p1" }, others, new Set(["asked"]));
  it("counts cuts that died and a mother that was archived", () => {
    expect(isLost({ ...batch({ plantCount: 0 }), lastStage: "Clone" })).toBe(true);
    expect(isLost({ ...batch({ stage: "Archived", isMother: true }), lastStage: "Veg" })).toBe(true);
  });
  it("counts nothing that was no backup, like last run's plant", () => {
    expect(isLost()).toBe(false);
    expect(isLost({ ...batch({ stage: "Archived" }), lastStage: "Dried" })).toBe(false);
    expect(isLost({ ...batch({ stage: "Flower", plantCount: 0 }), lastStage: "Flower" })).toBe(false);
    expect(isLost({ ...batch({ plantCount: 0, splitInto: [] }), lastStage: "Clone" })).toBe(false);
  });
  it("says nothing while another one grows", () => {
    expect(isLost({ ...batch({ plantCount: 0 }), lastStage: "Clone" }, { ...batch({ id: "b" }), lastStage: "Clone" })).toBe(false);
  });
});

describe("huntNameError", () => {
  it("wants a name that fits", () => {
    expect(huntNameError("")).toBeDefined();
    expect(huntNameError("a".repeat(MAX_HUNT_NAME))).toBeUndefined();
    expect(huntNameError("a".repeat(MAX_HUNT_NAME + 1))).toBeDefined();
  });
});

describe("mixedStrainsQuestion", () => {
  it("only asks for more than one strain", () => {
    expect(mixedStrainsQuestion(["Zkittlez", "Zkittlez"])).toBeUndefined();
    expect(mixedStrainsQuestion(["Zkittlez", "Gelato"])).toBe("This hunt will have 2 strains in it: Gelato, Zkittlez.");
  });
});

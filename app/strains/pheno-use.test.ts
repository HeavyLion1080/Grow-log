import { describe, expect, it } from "vitest";
import { editText, phenoNames } from "../batches/batch-edit";
import { blockedError, mayHaveHadBatch, phenoBlocker } from "./pheno-use";

const edit = (from: string, to: string, more = {}, reason = "") =>
  editText({ pheno: { from, to }, ...more }, { reason });

describe("a pheno whose batch was edited to another one (T159)", () => {
  it("counts as used, and only that number", () => {
    const moved = [edit("Gelato #17", "Runtz #2")];
    expect([17, 1, 7, 2].map((n) => mayHaveHadBatch(n, moved))).toEqual([true, false, false, false]);
  });

  it("reads the text phenoNames writes, with a breeder too", () => {
    const side = (strainId: string, breeder: string, number: number) => ({ strainId, strain: "Gelato", breeder, number });
    const { from, to } = phenoNames(side("g", "Seedsman", 5), side("x", "Ethos (US)", 6));
    expect(from).toBe("Gelato (Seedsman) #5");
    expect(mayHaveHadBatch(5, [edit(from, to)])).toBe(true);
  });

  it("reads past a number in a strain's name", () => {
    expect(mayHaveHadBatch(3, [edit("Gelato #41 #3", "Runtz #6")])).toBe(true);
    expect(mayHaveHadBatch(41, [edit("Gelato #41 #3", "Runtz #6")])).toBe(false);
    expect(mayHaveHadBatch(5, [edit("Road #9 to Hell #5", "Runtz #6")])).toBe(true);
  });

  it("leaves out the grower's reason, and edits of something else", () => {
    const reason = "Pheno changed from Gelato #8 to Gelato #9.";
    expect(mayHaveHadBatch(8, [edit("Runtz #5", "Runtz #6", {}, reason)])).toBe(false);
    expect(mayHaveHadBatch(8, [editText({ label: { from: "cut #8 to keep", to: "x" } })])).toBe(false);
  });
});

describe("removing phenos (T159)", () => {
  it("refuses one with a batch or a keeper tick", () => {
    const blocker = (hasBatch: boolean, isKeeper: boolean) =>
      phenoBlocker({ number: 1, hasBatch, isKeeper }, []);
    expect([blocker(false, false), blocker(true, true), blocker(false, true)]).toEqual([undefined, "batch", "keeper"]);
  });

  it("names each number and why", () => {
    expect(blockedError([{ number: 3, blocker: "keeper" }, { number: 1, blocker: "batch" }, { number: 2, blocker: "batch" }])).toBe(
      "#1 and #2 have a batch now or had one before, and a number is never used for another plant. #3 is a keeper. Untick it under Keepers first. Nothing was removed.",
    );
  });
});

import { describe, expect, it } from "vitest";
import { editText, phenoNames } from "../batches/batch-edit";
import { blockedError, editQuestion, editsAwayFrom, phenoBlocker } from "./pheno-use";

const edit = (from: string, to: string, more = {}, reason = "") =>
  editText({ pheno: { from, to }, ...more }, { reason });

const mayHaveHadBatch = (number: number, edits: string[]) => editsAwayFrom(number, edits).length > 0;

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
      phenoBlocker({ hasBatch, isKeeper, isCandidate: false });
    expect(phenoBlocker({ hasBatch: false, isKeeper: false, isCandidate: true })).toBe("candidate");
    expect([blocker(false, false), blocker(true, true), blocker(false, true)]).toEqual([undefined, "batch", "keeper"]);
  });

  it("names each number and why", () => {
    expect(blockedError([{ number: 3, blocker: "keeper" }, { number: 1, blocker: "batch" }, { number: 2, blocker: "batch" }])).toBe(
      "#1 and #2 have a batch, maybe an archived one, and a number is never used for another plant. #3 is a keeper. Untick it as a keeper first. Nothing was removed.",
    );
  });
});

describe("the question before removing a number a batch was edited away from (T203)", () => {
  const typo = edit("Gelato #1700", "Gelato #17");

  it("says what happened, once, and ends with the strain as it's called now", () => {
    const along = editText({ pheno: { from: "Gelato #1700", to: "Gelato #17" } }, { along: "Jan" });
    expect(editQuestion("Gelato 41", [1700], [typo, along, edit("Runtz #2", "Runtz #3")])).toBe(
      "A batch was saved on Gelato #1700 and then changed to Gelato #17. Was Gelato 41 #1700 ever on a real plant or tag?",
    );
    expect(editQuestion("Gelato", [17], [typo])).toBeUndefined();
  });

  it("names every number that would go, and is the same whatever order the edits come in", () => {
    const edits = [typo, edit("Runtz #5", "Runtz #6"), edit("St. Glue #4 #5", "St. Glue #4 #6")];
    const question = editQuestion("Gelato", [3, 5, 1700], edits);
    expect(question).toMatch(/St\. Glue #4 #5 and then changed to St\. Glue #4 #6\. .*Was any of Gelato #3, #5 and #1700 ever/);
    expect(editQuestion("Gelato", [1700, 5, 3], edits.toReversed())).toBe(question);
  });

  it("counts the edits past the third", () => {
    const edits = ["A", "B", "C", "D", "E"].map((n) => edit(`${n} #5`, `${n} #6`));
    expect(editQuestion("A", [5], edits)).toMatch(/C #6\. 2 more like that\. Was A #5 ever/);
    // The strain's own is always named.
    expect(editQuestion("E", [5], edits)).toMatch(/^A batch was saved on E #5 /);
  });
});

it("reads a number that went away with its whole seed pop (T62)", () => {
  const alone = editText({ pheno: { from: "Gelato #4", to: "Runtz #6" } }, { isWholePheno: true });
  expect(editsAwayFrom(4, [alone])).toEqual([{ from: "Gelato #4", to: "Runtz #6" }]);
  const text = editText({ pheno: { from: "Gelato #4", to: "Runtz #6" } }, { isWholePop: true, reason: "Mixed up." });
  expect(editsAwayFrom(4, [text])).toEqual([{ from: "Gelato #4", to: "Runtz #6" }]);
});

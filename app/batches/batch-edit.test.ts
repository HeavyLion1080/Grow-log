import { describe, expect, test } from "vitest";
import { batchValues, editText, editWarning, originalCounts, phenoNames } from "./batch-edit";
import { activeEvents } from "./batch-status";

// First was split into A and B, and A into A1 and A2.
const family = [
  { id: "first", label: "First", startingPlantCount: 14 },
  { id: "a", originalId: "first", label: "A", startingPlantCount: 8 },
  { id: "b", originalId: "first", label: "B", startingPlantCount: 6 },
  { id: "a1", originalId: "a", label: "A1", startingPlantCount: 5 },
  { id: "a2", originalId: "a", label: "A2", startingPlantCount: 3 },
];

describe("originalCounts", () => {
  test("every batch it was split from changes by the same number", () => {
    expect(originalCounts(family, "a1", -2)).toEqual([
      { id: "a", label: "A", from: 8, to: 6 },
      { id: "first", label: "First", from: 14, to: 12 },
    ]);
    expect(originalCounts(family, "b", 1)).toEqual([
      { id: "first", label: "First", from: 14, to: 15 },
    ]);
  });

  test("nothing else changes without a split or a new count", () => {
    expect(originalCounts(family, "first", 3)).toEqual([]);
    expect(originalCounts(family, "a1", 0)).toEqual([]);
  });
});

describe("phenoNames", () => {
  const pheno = (strainId: string, strain: string, breeder: string, number: number) => ({
    strainId,
    strain,
    breeder,
    number,
  });

  test("adds the breeder only if both strains have the same name", () => {
    expect(phenoNames(pheno("1", "Gelato", "X", 4), pheno("1", "Gelato", "X", 5))).toEqual({
      from: "Gelato #4",
      to: "Gelato #5",
    });
    expect(phenoNames(pheno("1", "Gelato", "X", 4), pheno("2", "Gelato", "Y", 4))).toEqual({
      from: "Gelato (X) #4",
      to: "Gelato (Y) #4",
    });
  });
});

describe("editText", () => {
  test("a sentence per change, then the reason", () => {
    const text = editText(
      { label: { from: "jan", to: "Jan" }, count: { from: 12, to: 10 }, isMother: true },
      { reason: "Miscounted" },
    );
    expect(text).toBe(
      'Label changed from "jan" to "Jan". Starting plants changed from 12 to 10. Marked as a mother.\nMiscounted',
    );
    expect(editText({ isMother: false })).toBe("No longer marked as a mother.");
  });

  test("a reason alone is not a change", () => {
    expect(editText({}, { reason: "Miscounted" })).toBe("");
  });

  test("says which batch it changed along with", () => {
    expect(editText({ count: { from: 8, to: 6 } }, { along: "A1" })).toBe(
      'Starting plants changed from 8 to 6, along with "A1".',
    );
  });
});

describe("editWarning", () => {
  const noFlower = { isAutoflower: true, count: 0, archived: 0, split: 0 };

  test("nothing to ask if only the batch itself changes", () => {
    expect(
      editWarning({ pheno: "Gelato #5", alsoChanged: [], flower: noFlower, counts: [] }),
    ).toBeUndefined();
  });

  test("asks everything at once, on one line", () => {
    const warning = editWarning({
      pheno: "Auto #1",
      alsoChanged: ["First", "A", "B"],
      flower: { ...noFlower, count: 2 },
      counts: originalCounts(family, "a1", -2),
    });
    expect(warning).toContain('"First", "A" and "B" will change to Auto #1 too.');
    expect(warning).toContain("2 batches have a flip logged.");
    expect(warning).toContain('"A" from 8 to 6 and "First" from 14 to 12.');
    expect(warning).not.toContain("\n");
  });
});

test("what clones were cut from (T63)", () => {
  expect(editText({ cutFrom: { to: "Mom A" } })).toBe('Cut from set to "Mom A".');
  expect(editText({ cutFrom: { from: "Mom A", to: "Mom B" } })).toBe('Cut from changed from "Mom A" to "Mom B".');
  expect(editText({ cutFrom: { from: "Mom A" } })).toBe("Cut from taken off.");
  expect(editText({ cutFrom: { to: "Mom A" } }, { along: "Jan" })).toBe('Cut from set to "Mom A", along with "Jan".');
  const noFlower = { isAutoflower: false, count: 0, archived: 0, split: 0 };
  expect(editWarning({ pheno: "Gelato #5", alsoChanged: [], flower: noFlower, counts: [], unlinked: ["Mom A", "Jan"] })).toContain('between this batch and "Mom A" and "Jan"');
  expect(editWarning({ alsoChanged: ["c", "c2"], flower: noFlower, counts: [], isCutFromNew: true })).toContain('changes on "c" and "c2" too');
});

test("a split makes an open form out of date", () => {
  const batch = { phenoId: "p", label: "Jan", startingPlantCount: 12, isMother: false, motherBatchId: null };
  expect(batchValues({ ...batch, isSplit: true })).not.toBe(
    batchValues({ ...batch, isSplit: false }),
  );
});

test("an edit never counts as something that happened to the batch", () => {
  const event = (id: string, type: "cloned" | "edited") => ({ id, type, voidsEventId: null });
  expect(activeEvents([event("1", "cloned"), event("2", "edited")]).map((e) => e.id)).toEqual([
    "1",
  ]);
});

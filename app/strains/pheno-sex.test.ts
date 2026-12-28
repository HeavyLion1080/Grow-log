import { describe, expect, it } from "vitest";
import { archiveQuestion, bringBackQuestion, bySexThenNumber, phenoAsShown, readPhenosAsShown, sexCounts, sexQuestionKey, type SexBatch } from "./pheno-sex";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const batch = (phenoNumber: number, more: Partial<SexBatch> = {}): SexBatch => ({
  name: `Gelato #${phenoNumber} (Dec)`, pheno: `#${phenoNumber}`, plantCount: 1, isMother: false, isDrying: false, ...more,
});

describe("the ticked phenos (T124)", () => {
  it("come back the way they were shown", () => {
    const phenos = [{ id: A, sex: null }, { id: B, sex: "male" as const }];
    expect(readPhenosAsShown(phenos.map(phenoAsShown))).toEqual(phenos);
  });

  it("are refused if there are none, one is twice, or they aren't phenos", () => {
    expect(readPhenosAsShown([])).toBe("Tick at least one pheno.");
    expect(readPhenosAsShown([`${A}:`, `${A.toUpperCase()}:male`])).toBe("Each pheno can only be ticked once.");
    for (const bad of ["x:", `${A}:herm`, A, `${A}:male:x`]) expect(readPhenosAsShown([bad]), bad).toBe("Unknown pheno.");
  });

  it("list the ones not known first, and are counted", () => {
    const phenos = [{ number: 1, sex: "male" as const }, { number: 10, sex: null }, { number: 2, sex: null }, { number: 3, sex: "female" as const }];
    expect(bySexThenNumber(phenos).map((p) => p.number)).toEqual([2, 10, 1, 3]);
    expect(sexCounts(phenos)).toBe("1 male, 1 female, 2 not known");
    expect(sexCounts([{ sex: null }])).toBe("1 not known");
  });
});

describe("the question before archiving males (T124)", () => {
  it("names the batches and plants", () => {
    expect(archiveQuestion([batch(3)], 0)).toBe(
      "This archives 1 batch (1 plant): Gelato #3 (Dec). You can still find them under Archived batches.",
    );
  });

  it("points out mothers, several batches of a pheno, drying ones and moved starts", () => {
    const text = archiveQuestion([batch(3, { isMother: true }), batch(3, { name: "Gelato #3 (cuts)", plantCount: 12 }), batch(5, { isDrying: true })], 1);
    expect(text).toContain("This archives 3 batches (14 plants)");
    expect(text).toContain("Gelato #3 (Dec) is a mother.");
    expect(text).toContain("#3 has more than one batch, and they all go.");
    expect(text).toContain("Gelato #5 (Dec) is drying or dried.");
    expect(text).toContain("1 guessed start date moves back");
  });

  it("shortens a long list", () => {
    expect(bringBackQuestion(Array.from({ length: 9 }, (_, i) => batch(i + 1)))).toMatch(/Gelato #5 \(Dec\) and 4 more were archived/);
  });

  it("has a key for exactly these batches on that day", () => {
    const key = sexQuestionKey("archive", [B, A], "2026-12-01", 0);
    expect(sexQuestionKey("archive", [A, B], "2026-12-01", 0)).toBe(key);
    expect(sexQuestionKey("archive", [A], "2026-12-01", 0)).not.toBe(key);
    expect(sexQuestionKey("archive", [A, B], "2026-12-02", 0)).not.toBe(key);
    expect(sexQuestionKey("bring back", [A, B], "2026-12-01", 0)).not.toBe(key);
  });
});

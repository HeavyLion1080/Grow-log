import { describe, expect, it } from "vitest";
import { type BredPheno, type Cross, feminizedHints, lotStats, parentsOf, pollenFromOf, pollenLeft, readCross, readLot, readPollen, readTraits, relation, type SeedLot, traitRows } from "./crosses";

const ID = "00000000-0000-4000-8000-000000000001";
const get = (fields: Record<string, string>) => (name: string) => fields[name] ?? "";
const pheno = (id: string, more: Partial<BredPheno> = {}): BredPheno => ({ id, strainId: id, name: id, sex: null, seedLotId: null, isFromSeed: true, madePollen: false, ...more });
const cross = (id: string, motherPhenoId: string, fatherPhenoId?: string): Cross => ({
  id, batchId: "b", batchLabel: "B", motherPhenoId, at: new Date(), isEstimated: false, notes: null, fatherKind: fatherPhenoId ? "pheno" : "unknown", fatherPhenoId, fatherName: null,
  pollenId: null, pollenUsed: null, pollenFrom: null, isWhole: true, countsInAverages: false,
});

describe("how the parents are related", () => {
  // Gran and Gramps made kids 1 and 2, and Gran with another father made a half.
  const phenos = [pheno("gran"), pheno("gramps", { sex: "male" }), pheno("stranger"), pheno("kid1", { seedLotId: "l1" }), pheno("kid2", { seedLotId: "l1" }), pheno("half", { seedLotId: "l2" }), pheno("grandkid", { seedLotId: "l3" }), pheno("selfed", { seedLotId: "l4" }), pheno("sis", { strainId: "gran" })];
  const crosses = [cross("c1", "gran", "gramps"), cross("c2", "gran", "stranger"), cross("c3", "kid1", "stranger"), cross("c4", "gran", "gran")];
  const lots = ["1", "2", "3", "4"].map((n) => ({ id: `l${n}`, crossId: `c${n}` }) as SeedLot);
  const phenoById = (id: string) => phenos.find((p) => p.id === id);
  const parents = (id: string) => parentsOf(id, { phenoById, lotById: (l) => lots.find((x) => x.id === l), crossById: (c) => crosses.find((x) => x.id === c) });
  it.each([
    ["gran", "gran", "Selfed"],
    ["kid1", "gramps", "Backcross"],
    ["gran", "grandkid", "Backcross"],
    ["kid1", "kid2", "Sibling cross: "],
    ["kid1", "half", "Half siblings"],
    ["gran", "sis", "Sibling cross, probably"],
    ["kid2", "grandkid", "Related"],
    ["kid2", "selfed", "Half siblings"],
    ["gran", "stranger", "Outcross"],
  ])("%s and %s: %s", (mother, father, said) => {
    expect(relation(mother, father, { phenoById, parents })).toMatch(new RegExp(`^${said}`));
  });
  it("says nothing without a father", () => expect(relation("gran", undefined, { phenoById, parents })).toBeUndefined());
  it("knows what the pollen came from", () => {
    expect(pollenFromOf(cross("c", "gran", "gramps"), phenoById)).toBe("male");
    expect(pollenFromOf(cross("c", "gran", "x"), () => pheno("x", { madePollen: true }))).toBe("female");
    expect(pollenFromOf(cross("c", "gran", "stranger"), phenoById)).toBeUndefined();
    expect(pollenFromOf({ ...cross("c", "gran"), pollenFrom: "female" }, phenoById)).toBe("female");
  });
});

it("works out what's left of pollen", () => {
  const kept = { id: "p", amount: 2, goneOn: null };
  expect(pollenLeft(kept, [{ pollenId: "p", pollenUsed: 0.5 }, { pollenId: "p", pollenUsed: null }, { pollenId: "q", pollenUsed: 1 }])).toBe(1.5);
  expect(pollenLeft({ ...kept, goneOn: "2026-12-01" }, [])).toBe(0);
});
it("counts a lot of 100 with 20 popped", () => {
  const popped = Array.from({ length: 20 }, (_, i) => ({ phenoId: `${i}`, sex: i === 0 ? ("male" as const) : i < 10 ? ("female" as const) : null, hermed: i === 1, cameUp: i < 18 }));
  const stats = lotStats({ seedCount: 100 }, popped);
  expect(stats).toEqual({ popped: 20, left: 80, cameUp: 18, males: 1, females: 9, notSexed: 10, herms: 1, maleShare: 10, hermShare: 5 });
  expect(feminizedHints(stats)).toHaveLength(2);
  expect(feminizedHints({ males: 0, herms: 0 })).toEqual([]);
});
it("reads the forms", () => {
  expect(readCross(get({})).error).toBeDefined();
  expect(readCross(get({ fatherKind: "pheno" })).error).toBeDefined();
  expect(readCross(get({ fatherKind: "typed" })).error).toBeDefined();
  expect(readCross(get({ fatherKind: "pollen", pollenId: ID, pollenUsed: "0,5", covers: "part", countsInAverages: "on", fatherPhenoId: ID }))).toMatchObject({ value: { pollenId: ID, pollenUsed: 0.5, fatherPhenoId: null, isWhole: false, countsInAverages: true } });
  expect(readCross(get({ fatherKind: "unknown", pollenFrom: "female" }))).toMatchObject({ value: { pollenFrom: "female", isWhole: true } });
  expect(readPollen(get({ pollenAmount: "0", pollenUnit: "vials" })).error).toBeDefined();
  expect(readPollen(get({ pollenAmount: "2", pollenUnit: "vials", keptWhere: " Freezer " }))).toEqual({ value: { amount: 2, unit: "vials", keptWhere: "Freezer" } });
  expect(readLot(get({ seedCount: "1.5" }), "2026-12-28").error).toBeDefined();
  expect(readLot(get({ seedCount: "100", gotOn: "2026-12-29" }), "2026-12-28").error).toBeDefined();
  expect(readLot(get({ seedCount: "100" }), "2026-12-28")).toEqual({ value: { seedCount: 100, gotOn: null, keptWhere: null, notes: null } });
  const traits = readTraits(get({ feeder: "heavy", color: "Purple", thc: "24.5" }));
  expect(traits.error === undefined && traitRows(traits.value)).toEqual([{ name: "Feeding", value: "Heavy feeder" }, { name: "Bud color", value: "Purple" }, { name: "THC", value: "24.5%" }]);
  expect(readTraits(get({ feeder: "x" })).error).toBeDefined();
  expect(readTraits(get({ thc: "101" })).error).toBeDefined();
});

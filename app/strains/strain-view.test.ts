import { describe, expect, test } from "vitest";
import {
  breederChoices,
  hasStrainFilter,
  matchesStrain,
  matchesStrainSearch,
  readStrainView,
  sortStrains,
  strainViewQuery,
  type StrainRow,
} from "./strain-view";

let next = 0;
const strain = (name: string, breeder: string, more: Partial<StrainRow> = {}): StrainRow => ({
  id: `s${next++}`,
  name,
  breeder,
  cross: null,
  nicknames: [],
  isAutoflower: false,
  hasKeeper: false,
  growing: 0,
  hasMother: false,
  hasBatches: false,
  createdAt: next,
  ...more,
});
const params = (query: string) => new URLSearchParams(query);

describe("searching strains (T99)", () => {
  const gg4 = strain("Gorilla Glue #4", "GG Strains");
  test("any words, in any order, in the name, breeder or cross, without capitals or accents", () => {
    expect(matchesStrainSearch(gg4, "glue gorilla")).toBe(true);
    expect(matchesStrainSearch(gg4, "gg strains")).toBe(true);
    expect(matchesStrainSearch(strain("Crème", "X"), "creme")).toBe(true);
    expect(matchesStrainSearch(strain("Runtz", "X", { cross: "Zkittlez x Gelato" }), "gelato")).toBe(true);
    expect(matchesStrainSearch(gg4, "gelato")).toBe(false);
  });

  test("a nickname, on every strain that has it (T165)", () => {
    const [ethos, barneys] = ["Ethos", "Barney's"].map((b) => strain("Gorilla Glue", b, { nicknames: ["GG4"] }));
    expect([ethos, barneys].map((s) => matchesStrainSearch(s, "gg4"))).toEqual([true, true]);
    expect(matchesStrainSearch(ethos, "gg4 barneys")).toBe(false);
  });

  test('"#4" finds #4, not #40', () => {
    expect(matchesStrainSearch(gg4, "#4")).toBe(true);
    expect(matchesStrainSearch(strain("Cookies #40", "X"), "#4")).toBe(false);
    expect(matchesStrainSearch(gg4, "#")).toBe(true);
  });

  test("a few letters find one strain among 300", () => {
    const many = Array.from({ length: 299 }, (_, i) => strain(`Strain ${i}`, "Bulk"));
    const all = [...many, strain("Wedding Cake", "Seed Junky")];
    const view = readStrainView(params("search=wedd"), all);
    expect(all.filter((s) => matchesStrain(s, view)).map((s) => s.name)).toEqual(["Wedding Cake"]);
  });
});

describe("filtering and sorting strains", () => {
  const all = [
    strain("Zkittlez", "Seedsman", { growing: 2, hasBatches: true }),
    strain("Apple Fritter", "seedsman", { growing: 1, hasBatches: true }),
    strain("Blue Dream", "Seedsman", { hasBatches: true }),
    strain("Auto Mazar", "Dutch Passion", { isAutoflower: true, growing: 3, hasKeeper: true }),
  ];

  test("one breeder's strains growing now, sorted by name (the Done when)", () => {
    const view = readStrainView(params("breeder=Seedsman&growing=yes"), all);
    const shown = sortStrains(all, view.sort).filter((s) => matchesStrain(s, view));
    expect(shown.map((s) => s.name)).toEqual(["Apple Fritter", "Zkittlez"]);
  });

  test("autoflowers, keepers and not growing", () => {
    const names = (query: string) => {
      const view = readStrainView(params(query), all);
      return all.filter((s) => matchesStrain(s, view)).map((s) => s.name);
    };
    expect(names("kind=auto")).toEqual(["Auto Mazar"]);
    expect(names("kind=photo")).toHaveLength(3);
    expect(names("keepers=1")).toEqual(["Auto Mazar"]);
    expect(names("growing=no")).toEqual(["Blue Dream"]);
  });

  test("sorts by breeder, newest and most growing", () => {
    expect(sortStrains(all, "breeder").map((s) => s.name)).toEqual([
      "Auto Mazar",
      "Apple Fritter",
      "Blue Dream",
      "Zkittlez",
    ]);
    expect(sortStrains(all, "newest")[0].name).toBe("Auto Mazar");
    expect(sortStrains(all, "growing").map((s) => s.growing)).toEqual([3, 2, 1, 0]);
  });

  test("breeders ignore capitals, and the link keeps only what exists", () => {
    expect(breederChoices(all).map((c) => c.label)).toEqual(["Dutch Passion", "Seedsman"]);
    expect(readStrainView(params("breeder=Nobody&kind=x&growing=maybe&sort=odd"), all)).toEqual({
      search: undefined,
      breeder: undefined,
      kind: undefined,
      keepers: undefined,
      growing: undefined,
      sort: "name",
    });
  });

  test("goes back into the link the same way", () => {
    const view = readStrainView(params("breeder=seedsman&growing=yes&keepers=1&sort=growing"), all);
    expect(strainViewQuery(view)).toBe("?breeder=seedsman&growing=yes&keepers=1&sort=growing");
    expect(strainViewQuery({ sort: "name" })).toBe("");
  });
});

describe("mothers and last run (T166)", () => {
  const day = (d: number) => Date.UTC(2026, 10, d, 12);
  const old = strain("Old run", "A", { lastHarvest: { at: day(1), isEstimated: false } });
  const recent = strain("Recent", "A", { lastHarvest: { at: day(20), isEstimated: true } });
  const tieB = strain("Tie B", "A", { lastHarvest: { at: day(10), isEstimated: false } });
  const tieA = strain("Tie A", "A", { lastHarvest: { at: day(10), isEstimated: false } });
  const neverZ = strain("Z never", "A");
  const neverB = strain("B never", "A", { hasMother: true });

  test("longest since last run: never harvested first, then the oldest harvest, ties by name (T212)", () => {
    const sorted = sortStrains([neverZ, recent, tieB, neverB, old, tieA], "lastRun");
    expect(sorted.map((s) => s.name)).toEqual([
      "B never",
      "Z never",
      "Old run",
      "Tie A",
      "Tie B",
      "Recent",
    ]);
  });

  test("has a mother, and with not growing, what to run next (the Done when)", () => {
    const withMom = { ...old, hasMother: true };
    const growingMom = { ...recent, hasMother: true, growing: 2 };
    const view = readStrainView(params("mothers=1&growing=no&sort=lastRun"), []);
    expect(hasStrainFilter(view)).toBe(true);
    const shown = sortStrains([growingMom, neverB, withMom, tieA], view.sort).filter((s) =>
      matchesStrain(s, view),
    );
    expect(shown.map((s) => s.name)).toEqual(["B never", "Old run"]);
  });

  test("the mothers filter and the sort go back into the link", () => {
    const view = readStrainView(params("mothers=1&sort=lastRun"), []);
    expect(view).toMatchObject({ mothers: true, sort: "lastRun" });
    expect(strainViewQuery(view)).toBe("?mothers=1&sort=lastRun");
    expect(hasStrainFilter(readStrainView(params("mothers=0"), []))).toBe(false);
  });
});

import { expect, it } from "vitest";
import { type CrossParents, type Offspring, passesOn, rankParents, spread } from "./offspring";

let n = 0;
const plants = (crossId: string, count: number, frost: number, keepers = 0): Offspring[] =>
  Array.from({ length: count }, (_, i) => ({ id: `o${n++}`, crossId, status: i < keepers ? "keeper" : "undecided", isGrown: true, chart: { scores: { frost: { score: frost } }, smells: [] } }));

it("ranks 3 keepers out of 10 above 4 out of 40, and too few comes last", () => {
  const crosses: CrossParents[] = [{ id: "1", mother: "a", father: "m" }, { id: "2", mother: "b", father: "m2" }, { id: "3", mother: "c" }];
  const ranks = rankParents(crosses, [...plants("1", 10, 5, 3), ...plants("2", 40, 5, 4), ...plants("3", 4, 5, 4)]);
  expect(ranks.map((r) => [r.id, r.share])).toEqual([["a", 30], ["m", 30], ["b", 10], ["m2", 10], ["c", undefined]]);
});
it("doesn't count seeds that were only just popped", () => {
  const young = plants("1", 20, 5).map((o) => ({ ...o, isGrown: false }));
  expect(rankParents([{ id: "1", mother: "a", father: "m" }], [...plants("1", 10, 5, 3), ...young])[0]).toMatchObject({ share: 30, offspring: 10 });
});
it("counts the same two parents on three clones as one cross", () => {
  const same: CrossParents[] = [1, 2, 3].map((i) => ({ id: `s${i}`, mother: "r", father: "f" }));
  const other: CrossParents = { id: "x", mother: "x", father: "f" };
  expect(passesOn("r", [...same, other], [...same.flatMap((c) => plants(c.id, 3, 9)), ...plants("x", 3, 4)])).toEqual([]);
});
it("counts a self once", () => {
  expect(rankParents([{ id: "1", mother: "a", father: "a" }], plants("1", 5, 5, 1))).toEqual([{ id: "a", crosses: 1, offspring: 5, keepers: 1, share: 20 }]);
});
it("says how far apart the offspring are", () => {
  expect(spread([...plants("1", 1, 4), ...plants("1", 1, 9)])).toEqual([{ corner: "frost", low: 4, high: 9, average: 6.5, scored: 2 }]);
  expect(spread(plants("1", 1, 4))).toEqual([]);
});
it("points out what a parent passes on in most of its crosses, and nothing from one", () => {
  const crosses: CrossParents[] = [1, 2, 3, 4].map((i) => ({ id: `r${i}`, mother: "r", father: `f${i}` }));
  const others: CrossParents[] = [1, 2, 3, 4].map((i) => ({ id: `x${i}`, mother: "x", father: `f${i}` }));
  const grown = [1, 2, 3, 4].flatMap((i) => [...plants(`r${i}`, 3, i === 4 ? 5 : 8), ...plants(`x${i}`, 3, 5)]);
  expect(passesOn("r", [...crosses, ...others], grown).map((p) => p.text)).toEqual(["Frost higher than similar crosses in 3 of 4, 12 offspring"]);
  expect(passesOn("r", [crosses[0], ...others], grown)).toEqual([]);
  expect(passesOn("f1", [...crosses, ...others], grown)).toEqual([]);
});

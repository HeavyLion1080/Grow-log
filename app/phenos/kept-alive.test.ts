import { expect, it } from "vitest";
import { type AliveBatch, keptAlive } from "./kept-alive";

const batch = (change: Partial<AliveBatch>): AliveBatch => ({
  id: "b", phenoId: "p", stage: "Clone", plantCount: 1, isMother: false, isSplitUndone: false, isAutoflower: false, isClone: true, isRooted: false, ...change,
});
it.each<[string, Partial<AliveBatch>[]]>([
  ["Mother growing", [{ stage: "Veg", isMother: true, isClone: false }, { stage: "Flower" }]],
  ["Clone growing", [{ isRooted: true }]],
  ["Clone growing", [{ stage: "Veg" }]],
  ["Only clones that aren't rooted yet", [{}, { stage: "Flower" }]],
  ["In veg, with no clone of it yet", [{ stage: "Veg", isClone: false }]],
  ["Its mother is in flower, and there's no other backup", [{ stage: "Flower", isMother: true }]],
  ["Growing, but no mother or clone to keep it", [{ stage: "Flower" }]],
  ["Nothing of it is growing", [{ stage: "Drying" }]],
  ["Nothing of it is growing", [{ plantCount: 0, isRooted: true }, { phenoId: "other", isRooted: true }, { isSplitUndone: true, isRooted: true }]],
])("says %s", (said, batches) => {
  const { tag, warning } = keptAlive("p", batches.map(batch));
  expect(tag ?? warning).toBe(said);
});
it("doesn't ask it of an autoflower", () => {
  expect(keptAlive("p", [batch({ isAutoflower: true, stage: "Flower" })])).toEqual({});
});

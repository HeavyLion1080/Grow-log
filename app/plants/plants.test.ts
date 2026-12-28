import { describe, expect, it } from "vitest";
import { markText } from "./marks";
import { batchPlants, plantsNow, spotName, type PlantBatch, type PlantRow } from "./plants";

const row = (code: number, batchId: string, place?: Partial<PlantRow["place"]>): PlantRow => ({
  id: `p${code}`, code, batchId, marks: [], place: place && { batchId, spot: null, zoneId: null, isGone: false, ...place },
});
const batch = (id: string, more: Partial<PlantBatch> = {}): PlantBatch => ({ id, zoneId: "z1", isSplitUndone: false, ...more });
const lookUp = (list: PlantBatch[]) => (id: string) => list.find((b) => b.id === id);

describe("plantsNow and batchPlants", () => {
  it("counts IDs against the plants the batch has", () => {
    const find = lookUp([batch("A")]);
    const plants = plantsNow([row(2, "A"), row(1, "A"), row(3, "A", { isGone: true })], find);
    const seen = (plantCount: number) => {
      const { own, gone, missing } = batchPlants(plants, { ...batch("A"), plantCount }, find);
      return [own.map((p) => p.code), gone.map((p) => p.code), missing];
    };
    expect(seen(2)).toEqual([[1, 2], [3], 0]);
    expect(seen(1)).toEqual([[1, 2], [3], -1]);
    expect(seen(3)).toEqual([[1, 2], [3], 1]);
  });

  it("never guesses which new batch a plant went to", () => {
    const find = lookUp([batch("A", { splitInto: [{ id: "B" }, { id: "C" }] }), batch("B", { splitFrom: { id: "A" } }), batch("C", { splitFrom: { id: "A" } })]);
    const plants = plantsNow([row(1, "A"), row(2, "A", { batchId: "B" }), row(3, "A", { isGone: true })], find);
    const inB = batchPlants(plants, { ...find("B")!, plantCount: 2 }, find);
    expect([inB.own.map((p) => p.code), inB.unsorted.map((p) => p.code), inB.missing]).toEqual([[2], [1], 1]);
    expect(batchPlants(plants, { ...find("C")!, plantCount: 1 }, find).unsorted.map((p) => p.code)).toEqual([1]);
  });

  it("puts plants back once the split is undone", () => {
    const find = lookUp([batch("A"), batch("B", { splitFrom: { id: "A" }, isSplitUndone: true })]);
    const [plant] = plantsNow([row(1, "A", { batchId: "B", spot: 4, zoneId: "z1" })], find);
    expect(plant).toMatchObject({ batchId: "A", isUnsorted: false, spot: undefined });
  });

  it("forgets the spot once the batch moved to another zone", () => {
    const at = (zoneId: string) => plantsNow([row(1, "A", { spot: 1, zoneId: "z1" })], lookUp([batch("A", { zoneId })]))[0].spot;
    expect([at("z1"), at("z2")]).toEqual([1, undefined]);
  });
});

it("says things in words", () => {
  expect([1, 5, 9].map(spotName)).toEqual(["back left", "middle", "front right"]);
  expect(markText({ what: "height", isMore: false, heightCm: 61 })).toMatch(/^Shorter than the rest \(24/);
  expect(markText({ what: "other", isMore: null, heightCm: null })).toBe("Different from the rest");
});

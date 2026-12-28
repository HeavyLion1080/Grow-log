import { describe, expect, it } from "vitest";
import { everythingSeen, findings, type SpotBatch } from "./spot-or-plant";

const at = (day: number) => new Date(Date.UTC(2026, 0, day, 12));
const event = (id: string, type: string, day: number, more = {}) => ({ id, type, zoneId: null, occurredAt: at(day), ...more });
const batch = (id: string, zoneId: string, ...more: SpotBatch["history"]): SpotBatch => ({ id, phenoId: id[0], isSplitUndone: false, history: [event(`${id}-move`, "moved", 1, { zoneId }), ...more] });
const herm = (id: string, plantCode?: number) => event(id, "herm", 5, { plantCode });
const rooms = new Map([["z1", "flower"], ["z2", "flower"], ["z3", "flower"], ["z4", "flower"], ["v", "veg"]] as const);
const found = (batches: SpotBatch[], marks: Parameters<typeof everythingSeen>[1] = [], places: Parameters<typeof everythingSeen>[2] = []) => findings(batches, everythingSeen(batches, marks, places), rooms);

describe("the spot", () => {
  it("points out a zone where 3 different phenos hermed, not one herm on its own", () => {
    const three = [batch("a", "z1", herm("h1")), batch("b", "z1", herm("h2")), batch("c", "z1", herm("h3")), batch("d", "z1"), batch("e", "z2"), batch("f", "v")];
    expect(found(three)).toEqual({ spots: [{ zoneId: "z1", what: "Herm", phenoIds: ["a", "b", "c"], of: 4, elsewhere: { had: 0, of: 1 }, spot: undefined }], plants: [] });
    expect(found(three.slice(1)).spots).toEqual([]);
  });
  it("counts a herm from before a split once, and the same pheno once", () => {
    const shared = herm("h1");
    expect(found([batch("a", "z1", shared), batch("a2", "z1", shared), batch("a3", "z1", herm("h2")), batch("b", "z1", herm("h3"))]).spots).toEqual([]);
  });
  it("says nothing when it's as common in the other zones", () => {
    const all = ["z1", "z2"].flatMap((z) => ["a", "b", "c"].map((p) => batch(`${p}${z}`, z, herm(`h${p}${z}`))));
    expect(found(all).spots).toEqual([]);
  });
  it("names the corner, also for marks, by where the batch stood that day", () => {
    const batches = ["a", "b", "c"].map((p) => batch(p, "z1", event(`${p}-left`, "moved", 20, { zoneId: "z2" })));
    const marks = batches.map((b, i) => ({ id: `m${i}`, batchId: b.id, plantCode: i, what: "height" as const, isMore: false, seenAt: at(8) }));
    const places = batches.map((_, i) => ({ plantCode: i, zoneId: "z1", spot: 1 }));
    expect(found(batches, marks, places).spots).toMatchObject([{ zoneId: "z1", what: "Shorter", spot: 1 }]);
  });
  it("leaves pests out", () => {
    const pest = (id: string) => event(id, "problem", 5, { aspect: "pest", detail: "Thrips" });
    expect(found([batch("a", "z1", pest("1")), batch("b", "z1", pest("2")), batch("c", "z1", pest("3"))]).spots).toEqual([]);
  });
});

it("says it may be the plant when one pheno gets it in 3 zones", () => {
  const own = ["z1", "z2", "z3", "z4"].map((z, i) => batch(`a${i}`, z, ...(i < 3 ? [herm(`h${i}`)] : [])));
  expect(found([...own, batch("a9", "v")])).toEqual({ spots: [], plants: [{ phenoId: "a", what: "Herm", zones: 3, of: 4 }] });
});

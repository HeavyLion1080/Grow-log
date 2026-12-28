import { describe, expect, it } from "vitest";
import type { EventType } from "@/db/event-types";
import { compareRows, profileRows, yieldsOf, type ProfileBatch, type ProfileEvent } from "./pheno-profile";

const clock = { today: "2026-12-27", timeZone: "America/New_York" };
let ids = 0;
/** An event this many days after Jan 1, 2026. */
const on = (type: EventType, day: number, more: Partial<ProfileEvent> = {}): ProfileEvent => ({
  id: `e${ids++}`, type, occurredAt: new Date(Date.UTC(2026, 0, 1 + day, 17)), isEstimated: false, notes: null, lossCount: null,
  weightGrams: null, weighedAs: null, trimGrams: null, larfGrams: null, heightCm: null, aspect: null, detail: null, score: null, review: null, ...more,
});
const batch = (history: ProfileEvent[], more: Partial<ProfileBatch> = {}): ProfileBatch => ({
  id: `b${ids++}`, startingPlantCount: 1, isAutoflower: false, isMother: false, history, ...more,
});
const values = (...batches: ProfileBatch[]) => Object.fromEntries(profileRows(batches, clock).map((r) => [r.key, r.value]));
const inches = (n: number) => ({ heightCm: n * 2.54 });

const grow = (veg: number, flower: number) => [
  on("cloned", 0), on("rooted", 10), on("to_veg", 12), on("flipped", 12 + veg), on("harvested", 12 + veg + flower),
];

describe("days", () => {
  it("averages over batches", () => {
    expect(values(batch(grow(20, 60)), batch(grow(31, 65)))).toMatchObject({ root: "10 days", veg: "25.5 days", flower: "62.5 days" });
  });

  it("counts what a split's parts share once, and what differs each time", () => {
    const shared = [on("cloned", 0), on("rooted", 8), on("to_veg", 10)];
    const parts = [batch([...shared, on("flipped", 30)]), batch([...shared, on("flipped", 40)]), batch(grow(20, 60))];
    const rows = profileRows(parts, clock);
    expect(rows.find((r) => r.key === "root")).toMatchObject({ value: "9 days", from: "average of 2" });
    expect(rows.find((r) => r.key === "veg")).toMatchObject({ value: "23.3 days", from: "average of 3" });
  });

  it("counts two batches with the same dates twice", () => {
    const rows = profileRows([batch(grow(20, 60)), batch(grow(20, 60)), batch(grow(26, 60))], clock);
    expect(rows.find((r) => r.key === "veg")).toMatchObject({ value: "22 days", from: "average of 3" });
    expect(rows.find((r) => r.key === "flower")).toMatchObject({ from: "average of 3" });
  });

  it("leaves out veg that didn't end in flower, mothers, and flower that didn't end in a harvest", () => {
    const culled = batch([on("cloned", 0), on("to_veg", 10), on("archived", 90)]);
    const mother = batch([on("cloned", 0), on("to_veg", 10), on("flipped", 200)], { isMother: true });
    const thrown = batch([on("cloned", 0), on("to_veg", 10), on("flipped", 30), on("archived", 50)]);
    expect(values(culled, mother)).toEqual({});
    expect(values(thrown)).toEqual({ veg: "20 days" });
  });

  it("leaves out stages combined with one never logged, and unknown starts", () => {
    expect(values(batch([on("cloned", 0), on("flipped", 40), on("harvested", 100)]))).toEqual({ flower: "60 days" });
  });

  it("counts both flowers of a revegged batch", () => {
    expect(values(batch([...grow(20, 60), on("to_veg", 100), on("flipped", 130), on("harvested", 200)])).flower).toBe("65 days");
  });
});

it("works out growth in veg from the first height to the one on the day of the flip", () => {
  const history = [on("cloned", 0), on("to_veg", 10), on("height", 10, inches(5)), on("height", 17, inches(7)), on("flipped", 24), on("height", 24, inches(12))];
  history[5].occurredAt = new Date(history[4].occurredAt.getTime() + 3_600_000);
  expect(values(batch(history)).growth).toBe("3.5 in a week");
  expect(values(batch([on("to_veg", 10), on("height", 10, inches(5)), on("height", 13, inches(7)), on("flipped", 24)])).growth).toBeUndefined();
});

describe("yield", () => {
  const cut = (grams: number, more = {}) => on("harvested", 90, { weightGrams: grams, weighedAs: "whole_plant", ...more });
  const dry = (grams: number | null) => on("dry_done", 100, { weightGrams: grams });

  it("adds up grams and plants, and never mixes trimmed with dry", () => {
    const a = batch([cut(1000), dry(200), on("trimmed", 102, { weightGrams: 150 })], { startingPlantCount: 2 });
    const b = batch([cut(500), dry(130)]);
    expect(yieldsOf([a, b])).toMatchObject({ trimmed: { grams: 150, plants: 2, batches: 1 }, dry: { grams: 330, plants: 3, batches: 2 } });
    expect(values(a, b)).toMatchObject({ trimmed: "75 g (2.65 oz)", dry: "110 g (3.88 oz)", "share-whole_plant": "23%" });
  });

  it("leaves out weights that aren't finished, and plants that died", () => {
    const more = batch([cut(1000), dry(200), on("trimmed", 102, { weightGrams: 50, aspect: "more" })]);
    expect(yieldsOf([more]).trimmed).toBeUndefined();
    const partly = batch([cut(1000), dry(200), on("dry_done", 104)]);
    expect(yieldsOf([partly]).dry).toBeUndefined();
    // The lowers were cut later and still dry.
    expect(yieldsOf([batch([cut(1000), dry(200), on("harvested", 105, { weightGrams: 300, weighedAs: "whole_plant" })])]).dry).toBeUndefined();
    const lost = batch([on("loss", 80, { lossCount: 1 }), cut(100), dry(20)]);
    expect(yieldsOf([lost])).toEqual({});
  });

  it("keeps the dry share of each way of weighing apart", () => {
    const buds = batch([cut(300, { weighedAs: "buds_only" }), dry(75)]);
    expect(values(batch([cut(1000), dry(200)]), buds)).toMatchObject({ "share-whole_plant": "20%", "share-buds_only": "25%" });
  });
});

it("averages ratings on each batch first, and leaves amber out", () => {
  const rate = (aspect: ProfileEvent["aspect"], day: number, score: number) => on("rating", day, { aspect, score });
  const often = batch([rate("vigor", 1, 2), rate("vigor", 2, 2), rate("vigor", 3, 2), rate("amber", 3, 20)]);
  const once = batch([rate("vigor", 1, 8), on("follow_up", 5, { score: 7 }), on("follow_up", 6)]);
  expect(values(often, once)).toEqual({ vigor: "5 of 10", response: "7 of 10" });
});

it("averages smoke reviews, apart from the living plant's terps", () => {
  const review = (day: number, scores: ProfileEvent["review"]) => on("smoke_review", day, { review: scores });
  const twice = batch([on("rating", 1, { aspect: "terps", score: 3 }), review(100, { potency: 8, bud_smell: 6 }), review(120, { potency: 6 })]);
  expect(values(twice, batch([review(90, { potency: 9 })]))).toEqual({
    terps: "3 of 10", "smoke-bud_smell": "6 of 10", "smoke-potency": "8 of 10",
  });
  expect(compareRows([profileRows([twice], clock)]).map((r) => r.name)).toContain("Smoke: smell, whole bud");
  // How long each had cured, over every review and not one per batch (T261).
  const cured = batch([on("dry_done", 95), review(100, { potency: 8 }), review(120, { potency: 6 })]);
  const from = (...own: ProfileBatch[]) => profileRows(own, clock).find((r) => r.key === "smoke-potency")!.from;
  expect(from(cured)).toBe("2 reviews, 5 to 25 days after dry");
  expect(from(cured, batch([review(90, { potency: 9 })]))).toBe("3 reviews, 5 to 25 days after dry, 1 from before dry done was logged");
});

it("counts herms per batch and problems by name", () => {
  const thrips = () => on("problem", 5, { aspect: "pest", detail: "Thrips" });
  expect(values(batch([on("herm", 5), on("herm", 9), thrips()]), batch([thrips()]))).toEqual({ herm: "1 of 2 batches", problems: "Thrips (2 times)" });
});

it("says so when a herm counts for each part of a split", () => {
  const shared = [on("cloned", 0), on("herm", 5)];
  const rows = profileRows([batch([...shared]), batch([...shared])], clock);
  expect(rows).toMatchObject([{ key: "herm", value: "2 of 2 batches", from: "each part of a split counted" }]);
});

it("puts phenos side by side, with every measure one of them has", () => {
  const rows = compareRows([profileRows([batch(grow(20, 60))], clock), profileRows([batch([on("herm", 5)])], clock)]);
  expect(rows.map((r) => [r.key, r.cells.map((c) => c?.value)])).toEqual([
    ["root", ["10 days", undefined]],
    ["veg", ["20 days", undefined]],
    ["flower", ["60 days", undefined]],
    ["herm", [undefined, "1 of 1 batch"]],
  ]);
});

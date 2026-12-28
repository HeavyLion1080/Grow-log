import { describe, expect, it, test } from "vitest";
import type { EventType } from "@/db/event-types";
import {
  askedBatchIds,
  asksForHarvest,
  beforeFlowerError,
  harvestCheck,
  harvestableNow,
  harvestKey,
  isWetWeightDay,
  guessedFlowerLater,
  pageHarvestQuestion,
  pageHarvestSeveral,
  splitAsksForHarvest,
  strainsOf,
  unaskedHarvestError,
  zoneFixHarvest,
} from "./harvest";

describe("harvestCheck", () => {
  test.each([
    ["Flower", 1, "harvest"],
    ["Flower", 0, "no plants"],
    ["Drying", 1, "already harvested"],
    ["Dried", 1, "already harvested"],
    // Harvested, so that's what's said, also if it has no plants left.
    ["Drying", 0, "already harvested"],
    ["Veg", 1, "not in flower"],
    ["Archived", 1, "not in flower"],
    [undefined, 1, "not in flower"],
  ] as const)("%s with %d plants: %s", (stage, plantCount, expected) => {
    expect(harvestCheck({ stage, plantCount })).toBe(expected);
  });
});

describe("asksForHarvest", () => {
  const list = (...types: EventType[]) =>
    types.map((type) => ({ type, zoneId: type === "moved" ? "z" : null, lossCount: null }));
  const flower = { stage: "Flower", plantCount: 4 } as const;

  it("asks for a batch still in flower, also an autoflower", () => {
    expect(asksForHarvest(flower, 4, list("cloned", "moved", "to_veg", "flipped"), [])).toBe(true);
    expect(asksForHarvest(flower, 4, list("sown", "moved", "flowering"), [])).toBe(true);
  });

  it("still asks if only a note or a move comes after it", () => {
    expect(asksForHarvest(flower, 4, list("sown", "flowering"), list("note", "moved"))).toBe(true);
  });

  it("doesn't ask if it's harvested, not in flower yet, or has no plants", () => {
    const before = list("sown", "flowering");
    expect(asksForHarvest({ stage: "Drying", plantCount: 4 }, 4, before, [])).toBe(false);
    expect(asksForHarvest({ stage: "Veg", plantCount: 4 }, 4, list("sown", "to_veg"), [])).toBe(false);
    expect(asksForHarvest({ stage: "Flower", plantCount: 0 }, 4, before, [])).toBe(false);
  });

  it("doesn't ask for a move from before it was in flower", () => {
    expect(asksForHarvest(flower, 4, list("sown", "to_veg"), list("flipped"))).toBe(false);
    // Went back to veg and was flipped again: a harvest in between would be wrong.
    expect(asksForHarvest(flower, 4, list("sown", "flipped"), list("to_veg", "flipped"))).toBe(false);
  });
});

it("gives the same batches the same key in any order", () => {
  expect(harvestKey("2026-12-21", ["b", "a"])).toBe(harvestKey("2026-12-21", ["a", "b"]));
  expect(harvestKey("2026-12-21", ["a"])).not.toBe(harvestKey("2026-12-20", ["a"]));
});

it("says to fix a guessed flower date first", () => {
  expect(beforeFlowerError("Dec 2, 2026", true)).toContain("only a guess");
  expect(beforeFlowerError("Dec 2, 2026", false)).not.toContain("guess");
});

describe("strainsOf", () => {
  const batch = (id: string, strainId: string, strainName: string, breeder = "HSO") => ({
    id, strainId, strainName, breeder,
  });

  it("groups batches by strain, by name", () => {
    expect(
      strainsOf([batch("1", "z", "Zkittlez"), batch("2", "b", "blue Dream"), batch("3", "z", "Zkittlez")]),
    ).toEqual([
      { id: "b", name: "blue Dream", batchIds: ["2"] },
      { id: "z", name: "Zkittlez", batchIds: ["1", "3"] },
    ]);
  });

  it("tells apart two strains with one name by their breeder", () => {
    expect(
      strainsOf([batch("1", "a", "Gelato", "X"), batch("2", "b", "gelato", "Y")]).map((s) => s.name),
    ).toEqual(["Gelato (X)", "gelato (Y)"]);
  });
});

describe("harvest on a split (T153)", () => {
  it("asks only in flower, going into a drying room", () => {
    expect(splitAsksForHarvest("Flower", "drying")).toBe(true);
    expect(splitAsksForHarvest("Flower", "flower")).toBe(false);
    expect(splitAsksForHarvest("Veg", "drying")).toBe(false);
    expect(splitAsksForHarvest("Flower", undefined)).toBe(false);
  });
});

describe("harvest after a zone fix (T153)", () => {
  const at = (day: number) => new Date(Date.UTC(2026, 11, day, 12));
  const e = (type: EventType, day: number) => ({
    type,
    occurredAt: at(day),
    zoneId: type === "moved" ? "z" : null,
    lossCount: null,
  });
  const batch = (own: ReturnType<typeof e>[], history: ReturnType<typeof e>[] = []) => ({
    startingPlantCount: 4,
    own,
    logged: [...history, ...own],
  });
  const first = e("moved", 1);
  const flip = e("flipped", 2);
  const late = e("moved", 20);

  it("into a drying room, says so while it's in flower", () => {
    const b = batch([e("cloned", 1), first, flip, late]);
    expect(zoneFixHarvest(b, late, "flower", "drying")).toBe("notHarvested");
    // Before the flip, it wasn't in flower on the day of the move.
    expect(zoneFixHarvest(b, first, "flower", "drying")).toBeUndefined();
    const cut = batch([first, flip, e("harvested", 20), late]);
    expect(zoneFixHarvest(cut, late, "flower", "drying")).toBeUndefined();
  });

  it("counts the stage from before a split, but says nothing on its original", () => {
    expect(zoneFixHarvest(batch([late], [first, flip]), late, "flower", "drying")).toBe("notHarvested");
    const original = batch([first, flip, late, e("split", 21)]);
    expect(zoneFixHarvest(original, late, "flower", "drying")).toBeUndefined();
  });

  it("out of a drying room, says the harvest saved with it is kept", () => {
    const cut = e("harvested", 20);
    expect(zoneFixHarvest(batch([first, flip, cut, late]), late, "drying", "flower")).toBe("harvestKept");
    expect(zoneFixHarvest(batch([cut, late], [first, flip]), late, "drying", "flower")).toBe(
      "harvestKeptOnlyMove",
    );
    const apart = e("harvested", 19);
    expect(zoneFixHarvest(batch([first, flip, apart, late]), late, "drying", "flower")).toBeUndefined();
  });

  it("between two drying rooms, says nothing", () => {
    const b = batch([first, flip, e("harvested", 20), late]);
    expect(zoneFixHarvest(b, late, "drying", "drying")).toBeUndefined();
  });
});

describe("harvestableNow", () => {
  const startedAt = new Date("2026-10-30T12:00:00Z");
  it("is set in flower with plants left, with when flower started", () => {
    expect(harvestableNow({ stage: "Flower", plantCount: 3, stageStartedAt: startedAt })).toEqual({
      plants: 3,
      flowerStartedAt: startedAt,
    });
  });
  test.each([
    ["Flower", 0],
    ["Veg", 3],
    ["Drying", 3],
    ["Archived", 3],
  ] as const)("is undefined in %s with %d plants", (stage, plantCount) => {
    expect(harvestableNow({ stage, plantCount, stageStartedAt: startedAt })).toBeUndefined();
  });
});

describe("pageHarvestQuestion", () => {
  const ny = "America/New_York";
  // A backdated flip on Oct 30 is saved at noon UTC.
  const harvestable = { plants: 4, flowerStartedAt: new Date("2026-10-30T12:00:00Z") };

  it("asks for a drying room, with the server's key", () => {
    expect(pageHarvestQuestion("b1", harvestable, "drying", "2026-12-31", ny)).toEqual({
      key: harvestKey("2026-12-31", ["b1"]),
      day: "2026-12-31",
      isFreezer: false,
      batches: 1,
      plants: 4,
      moving: 1,
      movingPlants: 4,
    });
  });
  it("asks on the day flower started", () => {
    expect(pageHarvestQuestion("b1", harvestable, "drying", "2026-10-30", ny)).toBeDefined();
  });
  it("doesn't ask for a day before flower started", () => {
    expect(pageHarvestQuestion("b1", harvestable, "drying", "2026-10-29", ny)).toBeUndefined();
  });
  it("reads the flower day on the device's calendar", () => {
    // 11 pm on Oct 30 in New York is Oct 31 in UTC.
    const lateFlip = { plants: 4, flowerStartedAt: new Date("2026-10-31T03:00:00Z") };
    expect(pageHarvestQuestion("b1", lateFlip, "drying", "2026-10-30", ny)).toBeDefined();
    expect(pageHarvestQuestion("b1", lateFlip, "drying", "2026-10-29", ny)).toBeUndefined();
  });
  it("asks with no flower date, like the server", () => {
    expect(pageHarvestQuestion("b1", { plants: 4 }, "drying", "2026-12-31", ny)).toBeDefined();
  });
  test.each([
    ["flower", harvestable],
    ["veg", harvestable],
    [undefined, harvestable],
    ["drying", undefined],
  ] as const)("doesn't ask for a %s room when harvestable is %o", (room, h) => {
    expect(pageHarvestQuestion("b1", h, room, "2026-12-31", ny)).toBeUndefined();
  });
  it("doesn't ask with no date picked", () => {
    expect(pageHarvestQuestion("b1", harvestable, "drying", "", ny)).toBeUndefined();
  });
});

describe("unaskedHarvestError", () => {
  it("refuses a harvest the server didn't ask about", () => {
    expect(unaskedHarvestError("yes", "move")).toMatch(/tap Only move it\.$/);
    // Move several can show its question or its Move button, so it names neither.
    expect(unaskedHarvestError("yes", "moveSeveral")).toMatch(/or move them without the harvest\.$/);
  });
  test.each(["no", null, undefined])("lets %s through", (answer) => {
    expect(unaskedHarvestError(answer, "move")).toBeUndefined();
  });
});

describe("isWetWeightDay (T207)", () => {
  test.each([
    ["2026-12-26", "2026-12-26", true],
    ["2026-12-25", "2026-12-26", false],
    ["2026-12-31", "2027-01-01", false],
    // The server doesn't know the device's day yet.
    ["2026-12-25", "", true],
  ])("%s when today is %j: %s", (day, today, expected) => {
    expect(isWetWeightDay(day, today)).toBe(expected);
  });
});

describe("pageHarvestSeveral (T214, T198)", () => {
  const ny = "America/New_York";
  const batch = (id: string, over: object = {}) => ({
    id,
    stage: "Flower" as const,
    plantCount: 4,
    zoneId: "bench",
    stageStartedAt: new Date("2026-10-30T12:00:00Z"),
    isStageStartEstimated: false,
    ...over,
  });
  const ask = (ticked: Parameters<typeof pageHarvestSeveral>[0], day = "2026-12-26") =>
    pageHarvestSeveral(ticked, "rack", "drying", day, ny);

  it("counts the ones in flower out of all that move, with the server's key", () => {
    const { question } = ask([
      batch("b2"),
      batch("b1"),
      batch("veg", { stage: "Veg", plantCount: 5 }),
      batch("empty", { plantCount: 0 }),
      batch("cut", { stage: "Drying", plantCount: 2 }),
    ]);
    expect(question).toEqual({
      key: harvestKey("2026-12-26", ["b1", "b2"]),
      day: "2026-12-26",
      isFreezer: false,
      batches: 2,
      plants: 8,
      moving: 5,
      movingPlants: 15,
    });
  });
  it("leaves out a batch already in that zone, which the server skips", () => {
    const { question } = ask([batch("b1"), batch("there", { zoneId: "rack" })]);
    expect(question).toMatchObject({ batches: 1, moving: 1 });
    expect(askedBatchIds(question!)).toEqual(["b1"]);
  });
  it("asks nothing with nothing ticked, no date, or another kind of room", () => {
    expect(ask([])).toEqual({ guessedLater: [] });
    expect(ask([batch("b1")], "")).toEqual({ guessedLater: [] });
    for (const room of ["flower", "veg", undefined] as const) {
      expect(pageHarvestSeveral([batch("b1")], "z", room, "2026-12-26", ny)).toEqual({ guessedLater: [] });
    }
  });
  it("lists a guessed flower date after the move, and stays quiet about an exact one", () => {
    const guess = batch("guess", { isStageStartEstimated: true });
    const { question, guessedLater } = ask([guess, batch("exact")], "2026-10-29");
    expect(question).toBeUndefined();
    expect(guessedLater).toEqual([guess]);
    // On the day itself it's in flower, so it's asked about instead.
    const onTheDay = ask([guess], "2026-10-30");
    expect(onTheDay.guessedLater).toEqual([]);
    expect(onTheDay.question?.batches).toBe(1);
  });
});

describe("guessedFlowerLater (T198)", () => {
  // 11 pm on Oct 30 in New York.
  const startedAt = new Date("2026-10-31T03:00:00Z");
  const guess = { plants: 4, flowerStartedAt: startedAt, isFlowerStartEstimated: true };
  const later = (h: Parameters<typeof guessedFlowerLater>[0], room: "drying" | "veg", day: string) =>
    guessedFlowerLater(h, room, day, "America/New_York");

  it("is the guessed date when the move is before it, on the device's calendar", () => {
    expect(later(guess, "drying", "2026-10-29")).toBe(startedAt);
    expect(later(guess, "drying", "2026-10-30")).toBeUndefined();
  });
  it("is nothing for an exact date, another room or a batch not in flower", () => {
    expect(later({ ...guess, isFlowerStartEstimated: false }, "drying", "2026-10-29")).toBeUndefined();
    expect(later(guess, "veg", "2026-10-29")).toBeUndefined();
    expect(later(undefined, "drying", "2026-10-29")).toBeUndefined();
  });
});

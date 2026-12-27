import { describe, expect, test } from "vitest";
import type { EventType } from "@/db/event-types";
import { fixLabel } from "./fix-label";
import {
  daysToSprout,
  formatHeight,
  heightClash,
  parseHeight,
  pistilDays,
  pistilsBlocker,
  popSprouts,
  sproutWarning,
  stretch,
  toInches,
} from "./growth";
import { stageStartedAt } from "./day-counter";
import { timelineOf } from "./timeline";

const timeZone = "America/New_York";
const cm = (inches: number) => Math.round(inches * 254) / 100;
/** An event on this day of November 2026, or on another hour of it. */
const event = (type: EventType, day: number, more = {}) => ({
  id: `${type}${day}`,
  type,
  occurredAt: new Date(Date.UTC(2026, 10, day, 17)),
  isEstimated: false,
  notes: null as string | null,
  heightCm: null as number | null,
  ...more,
});
const height = (day: number, inches: number, more = {}) => event("height", day, { heightCm: cm(inches), ...more });
const day = (n: number) => `2026-11-${String(n).padStart(2, "0")}`;

describe("a typed height", () => {
  test("comes back in inches as it was typed", () => {
    for (let i = 1; i <= 23600; i += 7) {
      const typed = (i / 100).toString();
      const read = parseHeight(typed);
      expect(read.error).toBeUndefined();
      if (read.error === undefined) expect(toInches(read.cm)).toBe(i / 100);
    }
    expect(parseHeight(" 30,5 ")).toEqual({ cm: 77.47 });
    expect(formatHeight(77.47)).toBe("30.5 in");
  });

  test("is refused when it isn't a height", () => {
    for (const bad of ["", "0", "0.00", "-3", "30.555", "30 in", "abc", "237"]) {
      expect(parseHeight(bad).error, bad).toBeTruthy();
    }
  });
});

describe("another height on the same day", () => {
  test("asks when it's far off, about the latest one that day", () => {
    const logged = [height(3, 12), height(4, 29), height(4, 30, { id: "latest" })];
    expect(heightClash(logged, cm(40), day(4), timeZone)?.id).toBe("latest");
    expect(heightClash(logged, cm(20), day(4), timeZone)?.id).toBe("latest");
  });

  test("doesn't ask when it's close, on another day or on a small plant", () => {
    expect(heightClash([height(4, 30)], cm(32), day(4), timeZone)).toBeUndefined();
    expect(heightClash([height(4, 30)], cm(40), day(5), timeZone)).toBeUndefined();
    expect(heightClash([height(4, 3)], cm(4.5), day(4), timeZone)).toBeUndefined();
  });
});

describe("stretch", () => {
  const grown = [event("cloned", 1), event("to_veg", 2), height(3, 6), event("flipped", 10)];

  test("is the tallest height after the flip over the one closest to it", () => {
    const s = stretch([event("to_veg", 2), height(8, 18), event("flipped", 10), height(11, 20), height(24, 36), height(28, 35)], timeZone)!;
    expect(s.ratio).toBeCloseTo(1.8);
    expect([s.from?.flowerDay, s.to?.flowerDay, s.isSoFar]).toEqual([2, 15, true]);
  });

  test("takes the one before the flip on a tie, and the latest of one day", () => {
    const tie = stretch([height(9, 18), event("flipped", 10), height(11, 19), height(20, 36)], timeZone);
    expect(tie?.from).toMatchObject({ cm: cm(18), flowerDay: 0 });
    const oneDay = stretch([event("flipped", 10), height(10, 18), height(10, 20), height(20, 40)], timeZone);
    expect(oneDay?.ratio).toBeCloseTo(2);
  });

  test("has no ratio without a height near the flip, or a later day's", () => {
    expect(stretch([...grown, height(20, 30)], timeZone)).toMatchObject({ from: undefined, ratio: undefined });
    expect(stretch([...grown, height(10, 20), height(10, 21)], timeZone)?.ratio).toBeUndefined();
    expect(stretch(grown.slice(0, 3), timeZone)).toBeUndefined();
  });

  test("works for autoflowers, leaves out heights after the harvest, and says what's a guess", () => {
    const auto = [event("sown", 1), event("flowering", 10, { isEstimated: true }), height(10, 10), height(20, 15), event("harvested", 22), height(25, 30)];
    const s = stretch(auto, timeZone)!;
    expect(s.ratio).toBeCloseTo(1.5);
    expect([s.isEstimated, s.isSoFar]).toEqual([true, false]);
  });
});

describe("first pistils", () => {
  const flipped = [event("to_veg", 1), event("flipped", 10)];

  test("count days from the flip, and leave the flower day alone", () => {
    const all = [...flipped, event("first_pistils", 19)];
    expect(pistilDays(all, timeZone)).toMatchObject([{ days: 9, isEstimated: false }]);
    expect(stageStartedAt(all)).toEqual(stageStartedAt(flipped));
  });

  test("have no count without a flip on or before that day", () => {
    const early = [event("to_veg", 1), event("first_pistils", 8), event("flipped", 10)];
    expect(pistilDays(early, timeZone)[0].days).toBeUndefined();
    expect(pistilDays([event("to_veg", 1), event("first_pistils", 8)], timeZone)[0].days).toBeUndefined();
    expect(pistilDays([event("flowering", 1), event("first_pistils", 8)], timeZone)[0].days).toBeUndefined();
  });

  test("on the day of a flip that was saved after them count 0 days", () => {
    const all = [event("to_veg", 1), event("first_pistils", 10), event("flipped", 10, { occurredAt: new Date(Date.UTC(2026, 10, 10, 20)) })];
    expect(pistilDays(all, timeZone)[0].days).toBe(0);
  });

  test("are taken once per flip, so a revegged plant has them again", () => {
    expect(pistilsBlocker(flipped, day(19), timeZone)).toBeUndefined();
    expect(pistilsBlocker(flipped, day(9), timeZone)).toMatch(/count from the flip/);
    const once = [...flipped, event("first_pistils", 19)];
    expect(pistilsBlocker(once, day(20), timeZone)).toMatch(/already has/);
    const again = [...once, event("to_veg", 21), event("flipped", 25)];
    expect(pistilsBlocker(again, day(28), timeZone)).toBeUndefined();
    expect(pistilDays([...again, event("first_pistils", 28)], timeZone).map((p) => p.days)).toEqual([9, 3]);
    expect(pistilsBlocker([...flipped, event("harvested", 20)], day(22), timeZone)).toMatch(/count from the flip/);
  });
});

describe("sprouting", () => {
  test("days to sprout is a length of time, unknown with an unknown sown date", () => {
    expect(daysToSprout([event("sown", 1), event("sprouted", 5)], timeZone)).toEqual({ days: 4, isEstimated: false });
    expect(daysToSprout([event("sown", 1)], timeZone)).toBeUndefined();
  });

  test("asks when the batch was past seedling by then", () => {
    expect(sproutWarning([event("sown", 1), event("moved", 1)])).toBeUndefined();
    expect(sproutWarning([event("sown", 1), event("to_veg", 9)])).toMatch(/past seedling/);
  });

  test("a pop counts what came up, was lost, and has no date", () => {
    const seed = (plantCount: number, ...types: EventType[]) => ({ plantCount, events: types.map((type) => ({ type })) });
    const pop = [
      seed(1, "sown", "sprouted"),
      seed(0, "sown", "sprouted", "loss"),
      seed(1, "sown", "to_veg", "archived"),
      seed(0, "sown", "loss"),
      seed(1, "sown"),
      seed(1, "sown", "archived"),
    ];
    expect(popSprouts(pop)).toEqual({ total: 6, up: 3, lost: 1, unlogged: 2 });
    // Popped before sprout dates could be logged: nothing to say.
    expect(popSprouts(pop.slice(2))).toBeUndefined();
  });
});

test("a fixed height says what it was changed to, also when its notes were added to", () => {
  const base = { zoneId: null, lossCount: null, weightGrams: null, weighedAs: null, voidsEventId: null, replacesEventId: null };
  const logged = [
    { ...base, ...height(4, 30), id: "a" },
    { ...base, ...event("voided", 5), id: "v", voidsEventId: "a" },
    { ...base, ...height(4, 40), id: "b", replacesEventId: "a", notes: "Measured again." },
  ];
  const { items } = timelineOf({ id: "x", label: "x", logged }, () => undefined, () => undefined);
  const old = items.find((i) => i.id === "a")!;
  expect(old.voided?.fix).toBe("height");
  expect(fixLabel(old)?.text).toBe("Height changed to 40 in");
  expect(items.find((i) => i.id === "b")?.isEdited).toBeUndefined();
});

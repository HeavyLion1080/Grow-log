import { describe, expect, test } from "vitest";
import type { EventType } from "@/db/event-types";
import { activeEvents, carriedOver, type Stage } from "./batch-status";
import {
  ageLabel,
  ageStart,
  dayNumber,
  daysToRoot,
  isStageStartEstimated,
  rootedLabel,
  stageDayLabel,
  stageDayRangeLabel,
  rangedStarts,
  stageStartedAt,
  type Clock,
  type NotedEvent,
} from "./day-counter";
import { stageLengths, totalDays } from "./stage-lengths";

const timeZone = "America/New_York";
const on = (today: string) => ({ today, timeZone });

/** Days in the latest time a batch was in a stage, like its page shows. */
const stageDays = (events: NotedEvent[], stage: Stage, clock: Clock) =>
  stageLengths(events, clock).findLast((l) => l.stages[0] === stage)?.days;

/** An event at a full time, or on a past day, which the app saves as noon UTC. */
function event(type: EventType, when: string): NotedEvent {
  const occurredAt = new Date(when.includes("T") ? when : `${when}T12:00:00Z`);
  return { type, occurredAt, notes: null };
}

/** An event whose date was guessed as `notes` says, or exact without them. */
const noted = (type: EventType, when: string, notes: string | null = null) => ({
  ...event(type, when),
  notes,
  isEstimated: notes !== null,
});

const clone = [
  event("cloned", "2026-11-01"),
  event("moved", "2026-11-01"),
  event("rooted", "2026-11-11"),
  event("to_veg", "2026-12-01"),
  event("flipped", "2026-12-29"),
];

describe("days in a stage", () => {
  test("the day a stage starts is day 1", () => {
    expect(stageDays(clone, "Flower", on("2026-12-29"))).toBe(1);
  });

  test("flipped 20 days ago is flower day 21", () => {
    expect(stageDays(clone, "Flower", on("2027-01-18"))).toBe(21);
  });

  test("the day the next stage starts isn't counted in the finished one", () => {
    expect(stageDays(clone, "Veg", on("2027-01-18"))).toBe(28);
    expect(stageDays(clone.slice(0, -1), "Veg", on("2026-12-28"))).toBe(28);
  });

  test("a finished stage stops counting", () => {
    const harvested = [...clone, event("harvested", "2027-03-01")];
    expect(stageDays(harvested, "Flower", on("2027-03-05"))).toBe(62);
    expect(stageDays(harvested, "Flower", on("2027-06-05"))).toBe(62);
    expect(stageDays(harvested, "Drying", on("2027-03-05"))).toBe(5);
  });

  test("a stage that was never logged has no days", () => {
    const skippedVeg = [event("cloned", "2026-11-01"), event("flipped", "2026-12-01")];
    expect(stageDays(skippedVeg, "Veg", on("2026-12-05"))).toBeUndefined();
    expect(stageDays([], "Veg", on("2026-12-05"))).toBeUndefined();
  });

  test("a stage logged twice counts from the first time", () => {
    const flippedTwice = [...clone, event("flipped", "2027-01-05")];
    expect(stageDays(flippedTwice, "Flower", on("2027-01-18"))).toBe(21);
  });

  test("going back to veg after flower starts veg again at day 1", () => {
    const revegged = [...clone, event("to_veg", "2027-01-10")];
    expect(stageDays(revegged, "Veg", on("2027-01-10"))).toBe(1);
    expect(stageDays(revegged, "Flower", on("2027-01-10"))).toBe(12);
  });

  test("events that don't change the stage don't affect the count", () => {
    const busy = [
      ...clone,
      event("moved", "2027-01-02"),
      event("loss", "2027-01-03"),
      event("note", "2027-01-04"),
    ];
    expect(stageDays(busy, "Flower", on("2027-01-18"))).toBe(21);
  });
});

describe("daysToRoot", () => {
  test("doesn't count the first day", () => {
    expect(daysToRoot(clone, timeZone)).toBe(10);
  });

  test("seed batches and unrooted clones have none", () => {
    expect(
      daysToRoot([event("sown", "2026-11-01"), event("rooted", "2026-11-11")], timeZone),
    ).toBeUndefined();
    expect(daysToRoot([event("cloned", "2026-11-01")], timeZone)).toBeUndefined();
  });
});

describe("days since the start", () => {
  test("the day it was cloned or sown is day 1", () => {
    expect(totalDays(clone, on("2026-11-01"))?.days).toBe(1);
    expect(totalDays([event("sown", "2026-11-01")], on("2026-11-30"))?.days).toBe(30);
  });

  test("keeps counting through every stage", () => {
    expect(totalDays(clone, on("2027-01-18"))?.days).toBe(79);
  });

  test("is undefined without a start", () => {
    expect(totalDays([], on("2026-11-01"))?.days).toBeUndefined();
  });
});

describe("calendar days", () => {
  // 9:30 pm on Dec 15 in New York, when it's already Dec 16 in UTC.
  const lateFlip = new Date("2026-12-16T02:30:00Z");

  test("a flip late in the evening counts from that day, not the UTC one", () => {
    expect(dayNumber(lateFlip, on("2026-12-15"))).toBe(1);
    expect(dayNumber(lateFlip, on("2026-12-16"))).toBe(2);
  });

  test("follows the device's time zone", () => {
    expect(dayNumber(lateFlip, { today: "2026-12-16", timeZone: "UTC" })).toBe(1);
  });

  test("daylight saving changes don't add or drop a day", () => {
    // The clocks go forward on Mar 14, 2027 and back on Nov 1, 2026.
    expect(dayNumber(new Date("2027-03-14T04:30:00Z"), on("2027-03-15"))).toBe(3);
    expect(dayNumber(new Date("2026-11-01T03:30:00Z"), on("2026-11-02"))).toBe(3);
  });
});

describe("voids and splits", () => {
  const stored = (id: string, e: NotedEvent, voidsEventId: string | null = null) => ({
    ...e,
    id,
    voidsEventId,
  });

  test("a voided flip is ignored", () => {
    const events = activeEvents([
      stored("a", event("cloned", "2026-11-01")),
      stored("b", event("to_veg", "2026-12-01")),
      stored("c", event("flipped", "2026-12-10")),
      stored("d", event("voided", "2026-12-11"), "c"),
    ]);
    expect(stageDays(events, "Flower", on("2026-12-12"))).toBeUndefined();
    expect(stageDays(events, "Veg", on("2026-12-12"))).toBe(12);
    expect(stageStartedAt(events)).toEqual(new Date("2026-12-01T12:00:00Z"));
  });

  test("a split batch carries on its original's count", () => {
    const history = [
      ...carriedOver([...clone, event("split", "2027-01-05")]),
      event("moved", "2027-01-05"),
    ];
    expect(stageDays(history, "Flower", on("2027-01-18"))).toBe(21);
    expect(daysToRoot(history, timeZone)).toBe(10);
    expect(totalDays(history, on("2027-01-18"))?.days).toBe(79);
  });
});

describe("autoflowers", () => {
  const auto = [
    event("sown", "2026-11-01"),
    event("to_veg", "2026-11-15"),
    event("flowering", "2026-12-01"),
  ];

  test("the day it started flowering is flower day 1 and ends veg", () => {
    expect(stageDays(auto, "Flower", on("2026-12-01"))).toBe(1);
    expect(stageDays(auto, "Flower", on("2026-12-21"))).toBe(21);
    expect(stageDays(auto, "Veg", on("2026-12-21"))).toBe(16);
  });

  test("a split carries it over, and voiding it goes back to veg", () => {
    const split = carriedOver([...auto, event("split", "2026-12-10")]);
    expect(stageDays(split, "Flower", on("2026-12-21"))).toBe(21);

    const stored = auto.map((e) => ({ ...e, id: e.type, voidsEventId: null as string | null }));
    const voided = { ...event("voided", "2026-12-12"), id: "void", voidsEventId: "flowering" };
    const active = activeEvents([...stored, voided]);
    expect(stageDays(active, "Flower", on("2026-12-21"))).toBeUndefined();
    expect(stageStartedAt(active)).toEqual(auto[1].occurredAt);
  });
});

describe("stageStartedAt", () => {
  test("is when the current stage started", () => {
    expect(stageStartedAt(clone)).toEqual(new Date("2026-12-29T12:00:00Z"));
    expect(stageStartedAt([])).toBeUndefined();
  });

  test("is undefined in the first stage if the start date is unknown", () => {
    const unknown = noted("cloned", "2026-11-26", "Start date unknown.");
    const withNotes = noted("cloned", "2026-11-26", "From a friend\nStart date unknown.");
    const veg = event("to_veg", "2026-12-06");
    expect(stageStartedAt([unknown, event("rooted", "2026-11-28")])).toBeUndefined();
    expect(stageStartedAt([withNotes])).toBeUndefined();
    expect(stageStartedAt([noted("sown", "2026-11-26", "Start date unknown.")])).toBeUndefined();
    expect(stageStartedAt(carriedOver([unknown, event("split", "2026-12-01")]))).toBeUndefined();
    expect(stageStartedAt([unknown, veg])).toEqual(veg.occurredAt);
  });

  test("counts from a guessed start, also one that moved back", () => {
    for (const guess of [
      "Estimated as 20 days before 2026-12-16.",
      "Guess moved back to fit an earlier event.",
    ]) {
      const guessed = noted("cloned", "2026-11-26", guess);
      expect(stageStartedAt([guessed])).toEqual(guessed.occurredAt);
    }
  });
});

describe("isStageStartEstimated", () => {
  const guessed = { ...event("flipped", "2026-12-29"), isEstimated: true };

  test("true only if the current stage's own start is a guess", () => {
    expect(isStageStartEstimated([...clone.slice(0, -1), guessed])).toBe(true);
    expect(isStageStartEstimated([...clone.slice(0, -1), guessed, event("harvested", "2027-03-01")])).toBe(false);
    expect(isStageStartEstimated(clone)).toBe(false);
  });
});

describe("stageDayLabel", () => {
  test.each([
    [1, 1],
    [7, 1],
    [8, 2],
    [21, 3],
    [22, 4],
    [28, 4],
    [29, 5],
  ])("day %i of veg and flower is in week %i", (day, week) => {
    expect(stageDayLabel("Veg", day)).toBe(`Veg day ${day} (week ${week})`);
    expect(stageDayLabel("Flower", day)).toBe(`Flower day ${day} (week ${week})`);
  });

  test("other stages only show the day, or nothing if days aren't counted", () => {
    expect(stageDayLabel("Seedling", 22)).toBe("Seedling day 22");
    expect(stageDayLabel("Clone", 10)).toBe("Clone day 10");
    expect(stageDayLabel("Drying", 9)).toBe("Drying day 9");
    expect(stageDayLabel("Dried", 9)).toBe("Dried");
    expect(stageDayLabel("Archived", 9)).toBe("Archived");
  });
});

describe("an autoflower's age", () => {
  const sown = noted("sown", "2026-11-01");
  const veg = noted("to_veg", "2026-11-15");
  const flowering = noted("flowering", "2026-12-01");

  test("counts from the day it was sown, with its week", () => {
    expect(ageLabel(dayNumber(sown.occurredAt, on("2026-12-30")))).toBe("Day 60 since sown (week 9)");
  });

  test("shows from veg until harvest", () => {
    expect(ageStart([sown])).toBeUndefined();
    expect(ageStart([sown, veg])).toBe(sown);
    expect(ageStart([sown, veg, flowering])).toBe(sown);
    expect(ageStart([sown, veg, flowering, noted("harvested", "2027-01-15")])).toBeUndefined();
  });

  test("carries on after a split", () => {
    expect(ageStart(carriedOver([sown, veg, noted("split", "2026-11-20")]))).toBe(sown);
  });

  test("a guessed sown date counts, but not an unknown one or a clone", () => {
    const guessed = noted("sown", "2026-11-01", "Estimated as 5 weeks before 2026-12-06.");
    expect(ageStart([guessed, veg])).toBe(guessed);
    expect(ageStart([noted("sown", "2026-11-15", "Start date unknown."), veg])).toBeUndefined();
    expect(ageStart([noted("cloned", "2026-11-01"), veg])).toBeUndefined();
  });
});

describe("rootedLabel", () => {
  const rootedAt = new Date("2026-12-10T12:00:00Z");
  test("says how long ago it rooted, and today on the day itself", () => {
    expect(rootedLabel(rootedAt, on("2026-12-10"))).toBe("Rooted today");
    expect(rootedLabel(rootedAt, on("2026-12-11"))).toBe("Rooted 1 day ago");
    expect(rootedLabel(rootedAt, on("2026-12-16"))).toBe("Rooted 6 days ago");
  });
  test("follows the device's day, not UTC's", () => {
    const lateEvening = new Date("2026-12-11T03:00:00Z");
    expect(rootedLabel(lateEvening, on("2026-12-11"))).toBe("Rooted 1 day ago");
  });
});

describe("stageDayRangeLabel (T48)", () => {
  test("one day when they're all on it, with the week in veg and flower", () => {
    expect(stageDayRangeLabel("Seedling", [9, 9])).toBe("Seedling day 9");
    expect(stageDayRangeLabel("Veg", [12])).toBe("Veg day 12 (week 2)");
  });
  test("a range, with one week or a range of weeks", () => {
    expect(stageDayRangeLabel("Veg", [12, 14, 13])).toBe("Veg day 12 to 14 (week 2)");
    expect(stageDayRangeLabel("Flower", [23, 20])).toBe("Flower day 20 to 23 (weeks 3 to 4)");
    expect(stageDayRangeLabel("Seedling", [8, 9])).toBe("Seedling day 8 to 9");
  });
  test("says the start is unknown when no day is known", () => {
    expect(stageDayRangeLabel("Seedling", [])).toBe("Seedling (start date unknown)");
    expect(stageDayRangeLabel("Dried", [3])).toBe("Dried");
  });
});

describe("a range with mothers (T189)", () => {
  const starts = (...mothers: boolean[]) => mothers.map((isKeptMother, id) => ({ id, isKeptMother }));
  const ranged = (...mothers: boolean[]) => {
    const result = rangedStarts(starts(...mothers));
    return [result.ranged.map((s) => s.id), result.suffix];
  };

  test("leaves kept mothers out and says how many", () => {
    expect(ranged(false, true, false)).toEqual([[0, 2], " + 1 mother"]);
    expect(ranged(true, false, true)).toEqual([[1], " + 2 mothers"]);
  });

  test("says nothing extra without mothers, or with only mothers", () => {
    expect(ranged(false, false)).toEqual([[0, 1], ""]);
    expect(ranged(true, true)).toEqual([[0, 1], ""]);
  });
});

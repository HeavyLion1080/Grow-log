import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { activeEvents, batchStatus } from "./batch-status";
import { dayNumber, daysInStage, daysToRoot, stageStartedAt } from "./day-counter";
import { dayIn } from "./event-time";
import {
  existingEvents,
  moveFollowsStart,
  readStepDates,
  startMovedBack,
  type StepDate,
  type StepDates,
} from "./existing-steps";

const timeZone = "America/New_York";
const today = "2026-12-15";
const clock = { today, timeZone };
const date = (day: string): StepDate => ({ kind: "date", day });
const ago = (days: number): StepDate => ({ kind: "ago", days });
const unknown: StepDate = { kind: "unknown" };
const noDates: StepDates = {
  start: unknown,
  rooted: unknown,
  to_veg: unknown,
  flipped: unknown,
  zone: unknown,
};

type Input = Parameters<typeof existingEvents>[0];
const run = (stage: Input["stage"], origin: Input["origin"], dates: Partial<StepDates>) =>
  existingEvents({ stage, origin, dates: { ...noDates, ...dates }, timeZone });
function eventsFor(...args: Parameters<typeof run>) {
  const { events, error } = run(...args);
  if (error !== undefined) throw new Error(error);
  return events;
}
const summary = (events: ReturnType<typeof eventsFor>) =>
  events.map((e) => [e.type, dayIn(timeZone, e.occurredAt), e.isEstimated]);

beforeEach(() => {
  vi.useFakeTimers();
  // 9 pm on the 15th in New York, already the 16th in UTC.
  vi.setSystemTime(new Date("2026-12-16T02:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("existingEvents", () => {
  test("flipped about 20 days ago is flower day 21, even late in the evening", () => {
    const events = eventsFor("Flower", "clone", { flipped: ago(20) });
    expect(dayNumber(stageStartedAt(events)!, clock)).toBe(21);
  });

  test("known dates are saved as they are, with the move last on its day", () => {
    const events = eventsFor("Flower", "clone", {
      start: date("2026-10-01"),
      rooted: date("2026-10-11"),
      to_veg: date("2026-10-15"),
      flipped: date("2026-11-25"),
      zone: date("2026-11-25"),
    });
    expect(summary(events)).toEqual([
      ["cloned", "2026-10-01", false],
      ["rooted", "2026-10-11", false],
      ["to_veg", "2026-10-15", false],
      ["flipped", "2026-11-25", false],
      ["moved", "2026-11-25", false],
    ]);
    expect(daysToRoot(events, timeZone)).toBe(10);
    expect(daysInStage(events, "Veg", clock)).toBe(41);
  });

  test("unknown rooted and veg dates are left out, so they have no day counts", () => {
    const events = eventsFor("Flower", "clone", { flipped: date("2026-11-25") });
    expect(summary(events)).toEqual([
      ["cloned", "2026-11-25", true],
      ["flipped", "2026-11-25", false],
      ["moved", "2026-11-25", true],
    ]);
    expect(daysInStage(events, "Veg", clock)).toBeUndefined();
    expect(daysToRoot(events, timeZone)).toBeUndefined();
  });

  test("an unknown start goes on the earliest day given, even if that's the move", () => {
    const events = eventsFor("Veg", "seed", {
      to_veg: date("2026-11-20"),
      zone: date("2026-11-10"),
    });
    expect(summary(events)).toEqual([
      ["sown", "2026-11-10", true],
      ["moved", "2026-11-10", false],
      ["to_veg", "2026-11-20", false],
    ]);
  });

  test.each([today, "2026-11-25"])("steps on the same day (%s) are a second apart", (day) => {
    const events = eventsFor("Flower", "clone", {
      start: date(day),
      rooted: date(day),
      to_veg: date(day),
      flipped: date(day),
    });
    expect(events.map((e) => e.type)).toEqual(["cloned", "rooted", "to_veg", "flipped", "moved"]);
    const times = events.map((e) => e.occurredAt.getTime());
    expect(times.slice(1).map((t, i) => t - times[i])).toEqual([1000, 1000, 1000, 1000]);
    expect(events.every((e) => e.occurredAt <= new Date())).toBe(true);
  });

  test("steps added just after midnight stay on that day", () => {
    vi.setSystemTime(new Date("2026-12-15T05:00:01Z"));
    const events = eventsFor("Flower", "seed", { flipped: date(today) });
    expect(events.map((e) => dayIn(timeZone, e.occurredAt))).toEqual([today, today, today]);
  });

  test("the current stage holds up if a later stage is voided", () => {
    const events = eventsFor("Flower", "seed", {
      start: date("2026-11-25"),
      to_veg: date("2026-11-25"),
      flipped: date("2026-11-25"),
    }).map((e) => ({ ...e, id: e.type, zoneId: null, lossCount: null, voidsEventId: null }));
    const voided = { ...events[0], id: "void", type: "voided" as const, voidsEventId: "flipped" };
    const active = activeEvents<(typeof events)[number] | typeof voided>([...events, voided]);
    expect(batchStatus(1, active).stage).toBe("Veg");
  });

  test.each([
    ["the current stage has no date", "Flower", { start: date("2026-10-01") }],
    ["the steps are out of order", "Flower", { to_veg: ago(10), flipped: ago(20) }],
    ["the start is after a step", "Veg", { start: ago(5), to_veg: ago(6) }],
    ["the move is before the start", "Veg", { start: ago(9), to_veg: ago(6), zone: ago(10) }],
    ["a date is in the future", "Veg", { to_veg: date("2026-12-16") }],
    ["a date isn't real", "Veg", { to_veg: date("2026-02-30") }],
    ["days ago isn't a whole number", "Veg", { to_veg: ago(1.5) }],
    ["days ago is below 0", "Veg", { to_veg: ago(-1) }],
    ["days ago is empty", "Veg", { to_veg: ago(NaN) }],
  ] as const)("refused if %s", (_why, stage, dates) => {
    expect(run(stage, "clone", dates).error).toBeTruthy();
  });

  test("refused if the time zone isn't real", () => {
    const dates = { ...noDates, to_veg: ago(3) };
    expect(
      existingEvents({ stage: "Veg", origin: "seed", dates, timeZone: "Nowhere/Here" }).error,
    ).toBeTruthy();
  });
});

test("readStepDates reads each kind of answer", () => {
  const formData = new FormData();
  formData.set("startKind", "date");
  formData.set("startDate", "2026-10-01");
  formData.set("to_vegKind", "ago");
  formData.set("to_vegAgo", "12");
  formData.set("flippedKind", "ago");
  formData.set("flippedAgo", "");
  expect(readStepDates(formData)).toEqual({
    start: date("2026-10-01"),
    rooted: unknown,
    to_veg: ago(12),
    flipped: ago(NaN),
    zone: unknown,
  });
});

describe("moveFollowsStart", () => {
  const check = (...args: Parameters<typeof run>) => {
    const [start, next] = eventsFor(...args);
    return moveFollowsStart(start, next, timeZone);
  };

  test("a move with no date of its own goes along", () => {
    expect(check("Clone", "clone", { start: ago(10) })).toBe(true);
  });

  test("a move date the grower gave stays put when the start was a guess", () => {
    expect(check("Veg", "seed", { to_veg: ago(10), zone: ago(30) })).toBe(false);
    expect(check("Veg", "seed", { to_veg: ago(10), zone: date("2026-11-15") })).toBe(false);
  });

  test("a normal batch's first move goes along, but not one from another day", () => {
    expect(check("Clone", "clone", { start: date("2026-12-01"), zone: date("2026-12-01") })).toBe(true);
    expect(check("Clone", "clone", { start: date("2026-12-01"), zone: date("2026-12-05") })).toBe(false);
  });
});

test("startMovedBack goes just before the event, stays estimated, and drops an old guess's note", () => {
  const before = new Date("2026-11-20T12:00:00Z");
  const [unknownStart] = eventsFor("Flower", "seed", { flipped: ago(20) });
  expect(startMovedBack(unknownStart, before)).toEqual({
    ...unknownStart,
    occurredAt: new Date("2026-11-20T11:59:59Z"),
  });
  const [guessedStart] = eventsFor("Seedling", "seed", { start: ago(20) });
  const moved = startMovedBack(guessedStart, before);
  expect(moved.isEstimated).toBe(true);
  expect(moved.notes).not.toContain("20 days");
});

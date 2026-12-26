import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { EventType } from "@/db/event-types";
import {
  currentStageStart,
  dayNumber,
  stageStartedAt,
  stillStartsStage,
  weekNumber,
} from "./day-counter";
import { knownDate } from "./existing-steps";
import { guessPreview } from "./guess-preview";

const timeZone = "America/New_York";
const clock = { today: "2026-12-15", timeZone };

beforeEach(() => {
  vi.useFakeTimers();
  // 9 pm on the 15th in New York, already the 16th in UTC.
  vi.setSystemTime(new Date("2026-12-16T02:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

const event = (id: string, type: EventType, day: string) => ({
  id,
  type,
  occurredAt: new Date(`${day}T12:00:00Z`),
  notes: null,
});

test("weeks start on days 1, 8, 15 and 22", () => {
  expect([1, 7, 8, 21, 22, 28, 29].map(weekNumber)).toEqual([1, 1, 2, 3, 4, 4, 5]);
});

describe("guessPreview", () => {
  test("gives the date, day and week for the event that starts the stage", () => {
    expect(guessPreview({ kind: "weeks", weeks: 3 }, clock, () => "flipped")).toBe(
      "About Nov 24, 2026, flower day 22 (week 4), counted from the flip",
    );
    expect(guessPreview({ kind: "ago", days: 20 }, clock, () => "flowering")).toBe(
      "About Nov 25, 2026, flower day 21 (week 3), counted from first pistils",
    );
    expect(guessPreview({ kind: "ago", days: 0 }, clock, () => "to_veg")).toBe(
      "About Dec 15, 2026, veg day 1 (week 1)",
    );
  });

  test("no week for stages counted in days", () => {
    const date = { kind: "ago", days: 9 } as const;
    expect(guessPreview(date, clock, () => "sown")).toBe("About Dec 6, 2026, seedling day 10");
    expect(guessPreview(date, clock, () => "cloned")).toBe("About Dec 6, 2026, clone day 10");
    expect(guessPreview(date, clock, () => "harvested")).toBe("About Dec 6, 2026, drying day 10");
  });

  test("only the date for other steps and for dried batches", () => {
    expect(guessPreview({ kind: "weeks", weeks: 3 }, clock)).toBe("About Nov 24, 2026");
    expect(guessPreview({ kind: "ago", days: 7 }, clock, () => "dry_done")).toBe("About Dec 8, 2026");
    expect(guessPreview({ kind: "weeks", weeks: 52 }, clock)).toBe("About Dec 16, 2025");
  });

  test("nothing for an exact, unknown or invalid date, or before the device's day is known", () => {
    expect(guessPreview({ kind: "date", day: "2026-12-01" }, clock)).toBeUndefined();
    expect(guessPreview({ kind: "unknown" }, clock)).toBeUndefined();
    expect(guessPreview({ kind: "weeks", weeks: NaN }, clock)).toBeUndefined();
    expect(guessPreview({ kind: "ago", days: -1 }, clock)).toBeUndefined();
    expect(guessPreview({ kind: "ago", days: 1 }, { ...clock, today: "" })).toBeUndefined();
  });

  test("matches the day count on the list once it's saved", () => {
    const known = knownDate({ kind: "weeks", weeks: 8 }, timeZone);
    if (known.error !== undefined) throw new Error(known.error);
    const onList = dayNumber(known.pickedAt, clock);
    expect(guessPreview({ kind: "weeks", weeks: 8 }, clock, () => "flipped")).toContain(
      `flower day ${onList} `,
    );
  });
});

describe("stillStartsStage", () => {
  const check = (events: ReturnType<typeof event>[], day: string) =>
    stillStartsStage(currentStageStart(events)!, day, timeZone);
  const sown = event("a", "sown", "2026-10-01");
  const veg = event("b", "to_veg", "2026-10-20");

  test("a flip can't go before veg, but can share its day", () => {
    const events = [sown, veg, event("c", "flipped", "2026-11-10")];
    expect(currentStageStart(events)?.eventId).toBe("c");
    expect(check(events, "2026-12-01")).toBe(true);
    expect(check(events, "2026-10-20")).toBe(true);
    expect(check(events, "2026-10-19")).toBe(false);
  });

  test("logged twice, the first one can't go past the second", () => {
    const events = [
      sown,
      veg,
      event("c", "flipped", "2026-11-01"),
      event("d", "flipped", "2026-11-10"),
    ];
    expect(currentStageStart(events)?.eventId).toBe("c");
    expect(currentStageStart(events)?.eventId && stageStartedAt(events)).toEqual(
      events[2].occurredAt,
    );
    expect(check(events, "2026-11-10")).toBe(true);
    expect(check(events, "2026-11-20")).toBe(false);
  });

  test("back to veg after a flip can't share the flip's day", () => {
    const events = [
      sown,
      event("c", "flipped", "2026-11-01"),
      event("d", "to_veg", "2026-11-10"),
    ];
    expect(currentStageStart(events)?.eventId).toBe("d");
    expect(check(events, "2026-11-02")).toBe(true);
    expect(check(events, "2026-11-01")).toBe(false);
  });

  test("no stage before it but the start, so any day works", () => {
    expect(check([sown, veg], "2026-09-01")).toBe(true);
    expect(check([sown], "2026-09-01")).toBe(true);
    expect(currentStageStart([])).toBeUndefined();
  });
});

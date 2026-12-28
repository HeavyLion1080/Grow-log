import type { EventType } from "@/db/event-types";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { activeEvents, batchStatus } from "./batch-status";
import { dayNumber, daysToRoot, stageStartedAt } from "./day-counter";
import { dayIn } from "./event-time";
import {
  type ExistingEvent,
  existingEvents,
  keepsMoveOrder,
  knownDate,
  moveFollowsStart,
  moveAlong,
  moveOrderChange,
  moveOrderWarning,
  moveSavedOnStage,
  harvestSavedWithMove,
  moveSavedWithHarvest,
  moveWithStart,
  readStepDates,
  startMovedBack,
  type StepDate,
  type StepDates,
  withGuess,
  isOnlyDayPrefix,
  notesAdded,
  withAddedText,
  withOwnText,
} from "./existing-steps";
import { stageLengths } from "./stage-lengths";

const timeZone = "America/New_York";
const today = "2026-12-15";
const clock = { today, timeZone };
const date = (day: string): StepDate => ({ kind: "date", day });
const ago = (days: number): StepDate => ({ kind: "ago", days });
const weeks = (n: number): StepDate => ({ kind: "weeks", weeks: n });
const unknown: StepDate = { kind: "unknown" };
const noDates: StepDates = {
  start: unknown,
  rooted: unknown,
  to_veg: unknown,
  flower: unknown,
  harvest: unknown,
  zone: unknown,
};

test("plants that hang already get a harvest, and their flip can be unknown (T233)", () => {
  const { events } = run("Drying", "clone", { harvest: ago(3) });
  expect(events?.map((e) => e.type)).toEqual(["cloned", "harvested", "moved"]);
  expect(run("Drying", "clone", {}).error).toContain("The harvest date is needed");
});

type Input = Parameters<typeof existingEvents>[0];
const run = (
  stage: Input["stage"],
  origin: Input["origin"],
  dates: Partial<StepDates>,
  isAutoflower = false,
) => existingEvents({ stage, origin, isAutoflower, dates: { ...noDates, ...dates }, timeZone });
function eventsFor(...args: Parameters<typeof run>) {
  const { events, error } = run(...args);
  if (error !== undefined) throw new Error(error);
  return events;
}
const event = (type: ExistingEvent["type"], occurredAt: Date): ExistingEvent => ({
  type,
  occurredAt,
  isEstimated: false,
  notes: null,
});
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
    const events = eventsFor("Flower", "clone", { flower: ago(20) });
    expect(dayNumber(stageStartedAt(events)!, clock)).toBe(21);
  });

  test("known dates are saved as they are, with the move last on its day", () => {
    const events = eventsFor("Flower", "clone", {
      start: date("2026-10-01"),
      rooted: date("2026-10-11"),
      to_veg: date("2026-10-15"),
      flower: date("2026-11-25"),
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
    expect(stageLengths(events, clock).find((l) => l.stages[0] === "Veg")?.days).toBe(41);
  });

  test("unknown rooted and veg dates are left out, so they have no day counts", () => {
    const events = eventsFor("Flower", "clone", { flower: date("2026-11-25") });
    expect(summary(events)).toEqual([
      ["cloned", "2026-11-25", true],
      ["flipped", "2026-11-25", false],
      ["moved", "2026-11-25", true],
    ]);
    expect(stageLengths(events, clock).find((l) => l.stages[0] === "Veg")?.days).toBeUndefined();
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
      flower: date(day),
    });
    expect(events.map((e) => e.type)).toEqual(["cloned", "rooted", "to_veg", "flipped", "moved"]);
    const times = events.map((e) => e.occurredAt.getTime());
    expect(times.slice(1).map((t, i) => t - times[i])).toEqual([1000, 1000, 1000, 1000]);
    expect(events.every((e) => e.occurredAt <= new Date())).toBe(true);
  });

  test("steps added just after midnight stay on that day", () => {
    vi.setSystemTime(new Date("2026-12-15T05:00:01Z"));
    const events = eventsFor("Flower", "seed", { flower: date(today) });
    expect(events.map((e) => dayIn(timeZone, e.occurredAt))).toEqual([today, today, today]);
  });

  test("the current stage holds up if a later stage is voided", () => {
    const events = eventsFor("Flower", "seed", {
      start: date("2026-11-25"),
      to_veg: date("2026-11-25"),
      flower: date("2026-11-25"),
    }).map((e) => ({ ...e, id: e.type, zoneId: null, lossCount: null, voidsEventId: null }));
    const voided = { ...events[0], id: "void", type: "voided" as const, voidsEventId: "flipped" };
    const active = activeEvents<(typeof events)[number] | typeof voided>([...events, voided]);
    expect(batchStatus(1, active).stage).toBe("Veg");
  });

  test.each([
    ["the current stage has no date", "Flower", { start: date("2026-10-01") }],
    ["the steps are out of order", "Flower", { to_veg: ago(10), flower: ago(20) }],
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

  test("an autoflower in flower gets a flowering event instead of a flip", () => {
    const dates = { start: date("2026-10-20"), to_veg: date("2026-11-05") };
    const exact = eventsFor("Flower", "seed", { ...dates, flower: date("2026-11-25") }, true);
    expect(summary(exact)).toEqual([
      ["sown", "2026-10-20", false],
      ["to_veg", "2026-11-05", false],
      ["flowering", "2026-11-25", false],
      ["moved", "2026-11-25", true],
    ]);
    expect(stageLengths(exact, clock).find((l) => l.stages[0] === "Flower")?.days).toBe(21);

    const guessed = eventsFor("Flower", "seed", { ...dates, flower: ago(20) }, true);
    expect(summary(guessed)[2]).toEqual(["flowering", "2026-11-25", true]);
    expect(run("Flower", "seed", dates, true).error).toContain("flowering date is needed");
  });

  test("refused if the time zone isn't real", () => {
    const dates = { ...noDates, to_veg: ago(3) };
    expect(
      existingEvents({
        stage: "Veg",
        origin: "seed",
        isAutoflower: false,
        dates,
        timeZone: "Nowhere/Here",
      }).error,
    ).toBeTruthy();
  });
});

test("readStepDates reads each kind of answer", () => {
  const formData = new FormData();
  formData.set("startKind", "date");
  formData.set("startDate", "2026-10-01");
  formData.set("to_vegKind", "ago");
  formData.set("to_vegAgo", "12");
  formData.set("flowerKind", "ago");
  formData.set("flowerAgo", "");
  formData.set("zoneKind", "weeks");
  formData.set("zoneWeeks", "3");
  expect(readStepDates(formData)).toEqual({
    start: date("2026-10-01"),
    rooted: unknown,
    to_veg: ago(12),
    flower: ago(NaN),
    harvest: unknown,
    zone: weeks(3),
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

describe("knownDate", () => {
  test("days ago counts from today on the device, even late in the evening", () => {
    expect(knownDate({ kind: "ago", days: 30 }, timeZone)).toEqual({
      day: "2026-11-15",
      pickedAt: new Date("2026-11-15T12:00:00Z"),
      guess: "Estimated as 30 days before 2026-12-15.",
    });
  });

  test("an exact date isn't a guess", () => {
    expect(knownDate({ kind: "date", day: "2026-11-15" }, timeZone)).toMatchObject({ guess: null });
  });

  test.each([
    [0, today, "0 weeks"],
    [1, "2026-12-08", "1 week"],
    // Goes back past the clock change on Nov 1.
    [8, "2026-10-20", "8 weeks"],
  ])("%s weeks ago counts back 7 days each", (n, day, text) => {
    expect(knownDate({ kind: "weeks", weeks: n }, timeZone)).toMatchObject({
      day,
      guess: `Estimated as ${text} before 2026-12-15.`,
    });
  });

  test.each([NaN, -1, 1.5, 521])("%s weeks ago is refused", (n) => {
    expect(knownDate({ kind: "weeks", weeks: n }, timeZone).error).toBeTruthy();
  });

  test.each([NaN, -1, 1.5, 3651])("%s days ago is refused", (days) => {
    expect(knownDate({ kind: "ago", days }, timeZone).error).toBeTruthy();
  });
});

describe("withGuess", () => {
  const first = "Estimated as 20 days before 2026-12-15.";
  const second = "Estimated as 30 days before 2026-12-15.";

  test("a new guess replaces the old one, and an exact date clears it", () => {
    const guessed = withGuess({ isEstimated: true, notes: first }, second);
    expect(guessed).toEqual({ isEstimated: true, notes: second });
    expect(withGuess(guessed, null)).toEqual({ isEstimated: false, notes: null });
  });

  test("the grower's own notes are kept all the way", () => {
    const own = "Topped twice.\nLooks good.";
    const guessed = withGuess({ isEstimated: false, notes: own }, first);
    expect(guessed.notes).toBe(`${own}\n${first}`);
    const again = withGuess(guessed, second);
    expect(again.notes).toBe(`${own}\n${second}`);
    expect(withGuess(again, null)).toEqual({ isEstimated: false, notes: own });
  });
});

test.each(["1 week", "0 weeks", "4 weeks", "20 days"])(
  "a guess of %s is replaced, and the grower's notes stay",
  (amount) => {
    const guessed = withGuess(
      { isEstimated: true, notes: `Mine\nEstimated as ${amount} before 2026-12-15.` },
      "Estimated as 3 weeks before 2026-12-16.",
    );
    expect(guessed.notes).toBe("Mine\nEstimated as 3 weeks before 2026-12-16.");
    expect(withGuess(guessed, null)).toEqual({ isEstimated: false, notes: "Mine" });
  },
);

describe("startMovedBack", () => {
  const before = new Date("2026-11-20T12:00:00Z");
  const justBefore = new Date("2026-11-20T11:59:59Z");

  test("goes just before the event and stays unknown if it was", () => {
    const [start, next] = eventsFor("Flower", "seed", { flower: ago(20) });
    expect(startMovedBack(start, next, before, timeZone)).toEqual([
      { ...start, occurredAt: justBefore },
    ]);
  });

  test("drops an old guess's note but keeps the grower's, and leaves an unknown move", () => {
    const [start, next] = eventsFor("Seedling", "seed", { start: ago(20) });
    const noted = { ...start, notes: `From a friend.\n${start.notes}` };
    const moved = startMovedBack(noted, next, before, timeZone);
    expect(moved).toHaveLength(1);
    expect(moved[0].isEstimated).toBe(true);
    expect(moved[0].notes).toBe("From a friend.\nGuess moved back to fit an earlier event.");
  });

  test("takes along a first move that only has the start's date", () => {
    const at = new Date("2026-12-05T12:00:00Z");
    const start = withGuess(event("cloned", at), "Estimated as 10 days before 2026-12-15.");
    const move = moveWithStart(event("moved", at), true);
    const moved = startMovedBack(start, move, before, timeZone);
    expect(moved.map((e) => [e.type, e.occurredAt, e.isEstimated])).toEqual([
      ["cloned", justBefore, true],
      ["moved", justBefore, true],
    ]);
    // An exact start date later clears both.
    expect(moveFollowsStart(moved[0], moved[1], timeZone)).toBe(true);
    expect(moveWithStart(moved[1], false)).toMatchObject({ isEstimated: false, notes: null });
  });
});

test("moveWithStart leaves a move whose date was never known as it is", () => {
  const [, move] = eventsFor("Clone", "clone", { start: ago(10) });
  expect(moveWithStart(move, false)).toEqual(move);
  expect(moveWithStart(move, true)).toEqual(move);
});

describe("moveSavedOnStage", () => {
  const find = (events: ReturnType<typeof eventsFor>, type: string) =>
    moveSavedOnStage(events, events.find((e) => e.type === type)!, timeZone)?.type;

  test("finds a move with no known date on the current stage's day only", () => {
    const events = eventsFor("Flower", "clone", { to_veg: ago(20), flower: ago(20) });
    expect(find(events, "flipped")).toBe("moved");
    expect(find(events, "to_veg")).toBeUndefined();
  });

  test("leaves a move the grower dated", () => {
    expect(find(eventsFor("Veg", "seed", { to_veg: ago(20), zone: ago(20) }), "to_veg")).toBeUndefined();
  });

  test("rooted on the clone day doesn't take the clone's move", () => {
    expect(find(eventsFor("Clone", "clone", { start: ago(20), rooted: ago(20) }), "rooted")).toBeUndefined();
  });

  test("leaves a move that's on another day than the stage", () => {
    const events = eventsFor("Veg", "seed", { to_veg: ago(20) }).map((e) =>
      e.type === "moved" ? { ...e, occurredAt: new Date("2026-12-01T12:00:00Z") } : e,
    );
    expect(find(events, "to_veg")).toBeUndefined();
  });
});

describe("keepsMoveOrder", () => {
  const at = (day: number) => new Date(Date.UTC(2026, 10, day, 12));
  const early = event("moved", at(5));
  const move = event("moved", at(10));
  const late = event("moved", at(15));
  const own = [early, event("flipped", at(10)), move, late];

  test.each([
    [4, false],
    // Saved again, it sorts after the one already at that time.
    [5, true],
    [14, true],
    [15, false],
    [16, false],
  ])("a move to Nov %i: %s", (day, expected) => {
    expect(keepsMoveOrder(own, move, at(day))).toBe(expected);
  });

  test("can't go later past a move at the same time as its old one", () => {
    expect(keepsMoveOrder([move, event("moved", at(10))], move, at(11))).toBe(false);
  });
});

describe("withOwnText (T58)", () => {
  test("puts the new text above how the date was guessed, and keeps that line", () => {
    const guess = "Estimated as 3 days before 2026-11-20.";
    expect(withOwnText({ isEstimated: true, notes: `Gnats\n${guess}` }, "Fungus gnats")).toBe(
      `Fungus gnats\n${guess}`,
    );
    expect(withOwnText({ isEstimated: false, notes: "Gnats" }, "Fungus gnats")).toBe("Fungus gnats");
  });

  test("empty text leaves only the guess line, or no notes at all (T163)", () => {
    const guess = "Estimated as 3 days before 2026-11-20.";
    expect(withOwnText({ isEstimated: true, notes: `Gnats\n${guess}` }, "")).toBe(guess);
    expect(withOwnText({ isEstimated: false, notes: "Gnats" }, "")).toBe(null);
  });

  test("a move saved on its stage is still found once its own notes are taken off (T163)", () => {
    const events = eventsFor("Flower", "clone", { to_veg: ago(20), flower: ago(20) });
    const move = events.find((e) => e.type === "moved")!;
    const guessOnly = move.notes;
    const withText = { ...move, notes: `Into tent 2\n${guessOnly}` };
    const emptied = { ...move, notes: withOwnText(withText, "") };
    expect(emptied.notes).toBe(guessOnly);
    const fixed = events.map((e) => (e === move ? emptied : e));
    const flip = fixed.find((e) => e.type === "flipped")!;
    expect(moveSavedOnStage(fixed, flip, timeZone)).toBe(emptied);
  });
});

describe("the move saved with a harvest (T154)", () => {
  const at = (day: number, hour = 12) => new Date(Date.UTC(2026, 11, day, hour));
  const e = (type: EventType, occurredAt: Date, more = {}) => ({
    type,
    occurredAt,
    isEstimated: false,
    notes: null as string | null,
    ...more,
  });
  const harvest = e("harvested", at(10));
  const hang = e("moved", at(10));

  test("is the next event, a move at the exact same time", () => {
    expect(moveSavedWithHarvest([e("flipped", at(1)), harvest, hang], harvest)).toBe(hang);
  });

  test("also when logged on their own for the same past day, since they share its time", () => {
    // pickedTime gives a backdated move the time of the batch's latest event that day.
    const loggedLater = e("moved", at(10), { notes: "Hung in the dry room" });
    expect(moveSavedWithHarvest([harvest, loggedLater], harvest)).toBe(loggedLater);
  });

  test("not a move at another time, after another event, or with an event that isn't a harvest", () => {
    expect(moveSavedWithHarvest([harvest, e("moved", at(11))], harvest)).toBeUndefined();
    const note = e("note", at(10), { notes: "Smells great" });
    expect(moveSavedWithHarvest([harvest, note, hang], harvest)).toBeUndefined();
    const flip = e("flipped", at(10));
    expect(moveSavedWithHarvest([flip, hang], flip)).toBeUndefined();
  });

  test("the harvest is found from its move by the same rule (T174)", () => {
    const flip = e("flipped", at(1));
    expect(harvestSavedWithMove([flip, harvest, hang], hang)).toBe(harvest);
    const later = e("moved", at(12));
    expect(harvestSavedWithMove([flip, harvest, hang, later], later)).toBeUndefined();
    expect(harvestSavedWithMove([harvest, e("note", at(10)), hang], hang)).toBeUndefined();
  });

  test("is still found after the move's zone was fixed, which keeps its time", () => {
    const fixed = { ...hang, zoneId: "right" };
    expect(moveSavedWithHarvest([harvest, fixed], harvest)).toBe(fixed);
  });

  test("goes along only if ticked, while a move saved on its stage always does", () => {
    expect(moveAlong([harvest, hang], harvest, timeZone, true)).toEqual({
      move: hang,
      isHarvestMove: true,
    });
    expect(moveAlong([harvest, hang], harvest, timeZone, false)).toBeUndefined();
    const events = eventsFor("Flower", "clone", { to_veg: ago(20), flower: ago(20) });
    const flip = events.find((x) => x.type === "flipped")!;
    expect(moveAlong(events, flip, timeZone, false)?.isHarvestMove).toBe(false);
    expect(moveAlong(events, flip, timeZone, false)?.move.type).toBe("moved");
  });
});

describe("withAddedText and notesAdded (T172)", () => {
  const guess = "Estimated as 3 days before 2026-11-20.";

  test("adds under the grower's text, and keeps the guess line last", () => {
    const flip = { isEstimated: true, notes: `Defoliated\n${guess}` };
    expect(withAddedText(flip, "Took it well")).toBe(`Defoliated\nTook it well\n${guess}`);
    expect(withAddedText({ isEstimated: false, notes: "Gnats" }, "Gone")).toBe("Gnats\nGone");
  });

  test("with no text of its own, the added text is all of it", () => {
    expect(withAddedText({ isEstimated: false, notes: null }, "Gone")).toBe("Gone");
    expect(withAddedText({ isEstimated: true, notes: guess }, "Gone")).toBe(`Gone\n${guess}`);
  });

  test("tells an addition from a change", () => {
    const before = { isEstimated: true, notes: `Gnats\n${guess}` };
    const added = { isEstimated: true, notes: `Gnats\nGone\n${guess}` };
    expect(notesAdded(before, added)).toBe(true);
    expect(notesAdded(before, { isEstimated: true, notes: `Fungus gnats\n${guess}` })).toBe(false);
    expect(notesAdded(before, { isEstimated: true, notes: `Gnats2\n${guess}` })).toBe(false);
    expect(notesAdded({ isEstimated: false, notes: null }, { isEstimated: false, notes: "Gone" })).toBe(
      false,
    );
  });
});

test("a follow-up that's only the date it starts with is nothing typed (T172)", () => {
  expect(isOnlyDayPrefix("Dec 24:")).toBe(true);
  expect(isOnlyDayPrefix(" Dec 4: ")).toBe(true);
  expect(isOnlyDayPrefix("Dec 24: took it well")).toBe(false);
  expect(isOnlyDayPrefix("Gnats")).toBe(false);
});

test("an addition to notes with Windows line breaks is still an addition (T172)", () => {
  expect(
    notesAdded({ isEstimated: false, notes: "a\r\nb" }, { isEstimated: false, notes: "a\nb\nc" }),
  ).toBe(true);
});

describe("moveOrderChange and moveOrderWarning (T199)", () => {
  type Ev = { id: string; type: string; zoneId: string | null; occurredAt: Date };
  const at = (day: number) => new Date(Date.UTC(2026, 11, day, 12));
  const mv = (id: string, zoneId: string, day: number): Ev => ({ id, type: "moved", zoneId, occurredAt: at(day) });
  const flip: Ev = { id: "flip", type: "flipped", zoneId: null, occurredAt: at(4) };
  /** The move on another day, after everything else that day, like a saved date fix. */
  const change = (logged: Ev[], move: Ev, day: number) => {
    const others = logged.filter((x) => x !== move);
    return moveOrderChange(
      logged,
      move,
      others.filter((x) => x.occurredAt <= at(day)),
      others.filter((x) => x.occurredAt > at(day)),
    );
  };
  const text = (logged: Ev[], move: Ev, day: number, isDried = false) => {
    const changed = change(logged, move, day);
    return (
      changed &&
      moveOrderWarning(changed, move, (x) => x.zoneId!, (x) => `Dec ${x.occurredAt.getUTCDate()}`, `Dec ${day}`, isDried)
    );
  };
  const a = mv("a", "A", 1);
  const b = mv("b", "B", 5);
  const c = mv("c", "C", 9);

  test("says nothing while it stays between the same moves", () => {
    expect(text([a, flip, b, c], b, 8)).toBeUndefined();
    expect(text([a, flip, b, c], b, 2)).toBeUndefined();
    expect(text([a, flip, b, c], c, 20)).toBeUndefined();
  });

  test("names the zone it would end up in when it passes the latest move", () => {
    expect(text([a, flip, b, c], b, 10)).toBe(
      "With this move on Dec 10, the batch would now be in B, not C, since this move would come after the one to C on Dec 9.",
    );
  });

  test("and when the latest move itself goes back", () => {
    expect(text([a, flip, b, c], c, 3, true)).toBe(
      "With this move on Dec 3, the batch would now be in B, not C, since its latest move would be the one to B on Dec 5. Its dry's room conditions can change too.",
    );
  });

  test("a day another move is on goes after that move", () => {
    expect(change([a, b, c], b, 9)?.newLatest).toBe(b);
  });

  test("warns when only the past changes, and counts several", () => {
    const d = mv("d", "D", 15);
    expect(text([a, b, c, d], b, 10)).toBe(
      "On Dec 10, this move would pass the one to C on Dec 9, so where the batch was on past days would change.",
    );
    expect(text([a, b, c, d], a, 10)).toBe(
      "On Dec 10, this move would pass 2 other moves, so where the batch was on past days would change.",
    );
  });

  test("the zone it's in now can stay the same while the past changes", () => {
    const back = mv("back", "A", 9);
    expect(text([a, b, back], back, 3)).toMatch(/^With this move on Dec 3, the batch would now be in B, not A/);
    const [x, y, z] = [mv("x", "B", 1), mv("y", "A", 5), mv("z", "B", 9)];
    expect(text([x, y, z], x, 7)).toMatch(/^On Dec 7, this move would pass the one to A on Dec 5/);
  });

  test("says nothing when it passes a move to the same zone", () => {
    const again = mv("again", "B", 9);
    expect(change([a, b, again], b, 12)).toBeUndefined();
  });

  test("a first move that goes back with a guessed start isn't passed", () => {
    // The start and first move were on Dec 1; the picked move went to Nov 28, so they moved before it.
    const first = { ...a, occurredAt: new Date("2026-11-28T11:59:59Z") };
    expect(moveOrderChange([a, b], b, [first], [])).toBeUndefined();
  });
});

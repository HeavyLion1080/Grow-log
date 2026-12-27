import { describe, expect, test } from "vitest";
import {
  daysApart,
  sameDayMoves,
  type MoveOption,
  groupedWarning,
  isSharedStep,
  sameDayEvents,
  sameDayToAdd,
  sameDayToUndo,
  sameDayNotes,
  type NoteOption,
  type StageEventOption,
  withSharedLines,
} from "./same-day";

const timeZone = "America/New_York";

let next = 0;
function flip(batchId: string, at: string, more: Partial<StageEventOption> = {}): StageEventOption {
  return {
    eventId: `e${++next}`,
    batchId,
    type: "flipped",
    occurredAt: new Date(at),
    isEstimated: true,
    weightGrams: null,
    name: `Gelato #${batchId}`,
    label: "A",
    isArchived: false,
    ...more,
  };
}

const ids = (events: StageEventOption[]) => events.map((e) => e.batchId);

describe("sameDayEvents", () => {
  const picked = flip("1", "2026-10-30T12:00:00Z");

  test("lists the same event on the same day, and leaves the picked batch out", () => {
    const all = [
      picked,
      flip("1", "2026-10-30T15:00:00Z"),
      flip("2", "2026-10-30T12:00:00Z"),
      flip("3", "2026-10-30T20:00:00Z"),
    ];
    expect(ids(sameDayEvents(all, picked, timeZone).goesAlong)).toEqual(["2", "3"]);
  });

  test("leaves out another day and another event", () => {
    const all = [
      picked,
      flip("2", "2026-10-31T12:00:00Z"),
      flip("3", "2026-10-30T12:00:00Z", { type: "to_veg" }),
    ];
    const { goesAlong, staying, archived } = sameDayEvents(all, picked, timeZone);
    expect(goesAlong).toEqual([]);
    expect(staying).toEqual([]);
    expect(archived).toBe(0);
  });

  test("the day is the grower's, not UTC", () => {
    // 11 PM on Oct 30 in New York is already Oct 31 in UTC.
    const all = [picked, flip("2", "2026-10-31T03:00:00Z"), flip("3", "2026-10-30T03:00:00Z")];
    expect(ids(sameDayEvents(all, picked, timeZone).goesAlong)).toEqual(["2"]);
  });

  test("a guessed date leaves exact ones as they are, an exact one takes them along", () => {
    const all = [picked, flip("2", "2026-10-30T12:00:00Z", { isEstimated: false })];
    expect(ids(sameDayEvents(all, picked, timeZone).staying)).toEqual(["2"]);

    const exact = { ...picked, isEstimated: false };
    expect(ids(sameDayEvents(all, exact, timeZone).goesAlong)).toEqual(["2"]);
  });

  test("archived batches are only counted", () => {
    const all = [picked, flip("2", "2026-10-30T12:00:00Z", { isArchived: true })];
    const { goesAlong, archived } = sameDayEvents(all, picked, timeZone);
    expect(goesAlong).toEqual([]);
    expect(archived).toBe(1);
  });
});

describe("isSharedStep", () => {
  test("only stage events, not the start, archive or a note", () => {
    expect(isSharedStep("flowering")).toBe(true);
    expect(isSharedStep("dry_done")).toBe(true);
    expect(isSharedStep("archived")).toBe(false);
    expect(isSharedStep("sown")).toBe(false);
    expect(isSharedStep("note")).toBe(false);
  });
});

describe("groupedWarning", () => {
  test("nothing to warn about", () => {
    expect(groupedWarning([])).toBeUndefined();
  });

  test("names the batches before each warning, in the same order every time", () => {
    const a = groupedWarning([
      { name: "B #2", warning: "Already harvested." },
      { name: "A #1", warning: "Already harvested." },
      { name: "C #3", warning: "Not rooted." },
    ]);
    const b = groupedWarning([
      { name: "C #3", warning: "Not rooted." },
      { name: "A #1", warning: "Already harvested." },
      { name: "B #2", warning: "Already harvested." },
    ]);
    expect(a).toBe("A #1, B #2: Already harvested. C #3: Not rooted.");
    expect(b).toBe(a);
  });

  test("a long list shows the first 5", () => {
    const warnings = ["1", "2", "3", "4", "5", "6", "7"].map((n) => ({
      name: `G #${n}`,
      warning: "Late.",
    }));
    expect(groupedWarning(warnings)).toBe("G #1, G #2, G #3, G #4, G #5 and 2 more: Late.");
  });
});

describe("sameDayToAdd (T179)", () => {
  const picked = flip("1", "2026-10-30T12:00:00Z");

  test("lists guesses, exact dates and split originals alike, one per batch", () => {
    const again = flip("2", "2026-10-30T20:00:00Z", { isEstimated: false });
    const all = [
      picked,
      flip("1", "2026-10-30T15:00:00Z"),
      flip("2", "2026-10-30T12:00:00Z"),
      again,
      flip("3", "2026-10-30T12:00:00Z", { splitInto: 2 }),
      flip("4", "2026-10-31T12:00:00Z"),
      flip("5", "2026-10-30T12:00:00Z", { type: "to_veg" }),
    ];
    const { listed } = sameDayToAdd(all, picked, timeZone);
    expect(ids(listed)).toEqual(["2", "3"]);
    expect(listed[0]).toBe(again);
  });

  test("lists archived batches too (T200)", () => {
    const all = [picked, flip("2", "2026-10-30T12:00:00Z", { isArchived: true })];
    expect(ids(sameDayToAdd(all, picked, timeZone).listed)).toEqual(["2"]);
  });
});

describe("the same notes on several batches (T200)", () => {
  const noted = (batchId: string, at: string, notes: string, more: Partial<NoteOption> = {}): NoteOption => ({ ...flip(batchId, at), type: "note", notes, ...more });
  const picked = noted("1", "2026-10-30T12:00:00Z", "Gnats");

  test("one per batch, on the same day, of the same type", () => {
    const latest = noted("2", "2026-10-30T20:00:00Z", "Gnats");
    const all = [picked, noted("2", "2026-10-30T12:00:00Z", "Gnats"), latest, noted("3", "2026-10-31T12:00:00Z", "Gnats"), noted("4", "2026-10-30T12:00:00Z", "Gnats", { type: "flipped" }), noted("5", "2026-10-30T12:00:00Z", "Else")];
    expect(sameDayNotes(all, picked, timeZone, (e) => e.notes === "Gnats")).toEqual([latest]);
  });

  test("a page only gets notes with a line that another batch has too, within a day", () => {
    const all = [picked, noted("2", "2026-10-30T20:00:00Z", "own\r\nGnats"), noted("3", "2026-11-05T12:00:00Z", "Gnats"), noted("4", "2026-10-30T12:00:00Z", "Else"), noted("4", "2026-10-30T13:00:00Z", "Else")];
    expect(withSharedLines(all).map((e) => e.batchId)).toEqual(["1", "2"]);
  });
});

describe("sameDayToUndo", () => {
  const at = "2026-12-20T12:00:00Z";
  const later = "2026-12-21T12:00:00Z";
  const harvest = (batchId: string, more: Partial<StageEventOption> = {}) =>
    flip(batchId, at, { type: "harvested", ...more });
  const picked = harvest("1");
  const undo = (...others: StageEventOption[]) =>
    sameDayToUndo([picked, ...others], picked, timeZone);

  test("lists exact and guessed dates, also when the picked one is a guess", () => {
    const result = undo(harvest("2", { isEstimated: false }), harvest("3"), flip("4", at));
    expect(ids(result!.listed)).toEqual(["2", "3"]);
  });

  test("counts archived, split and later-stage batches instead of listing them", () => {
    const result = undo(
      harvest("2", { isArchived: true }),
      harvest("3", { splitInto: 2 }),
      harvest("4"),
      flip("4", later, { type: "dry_done" }),
      harvest("5"),
    );
    expect(ids(result!.listed)).toEqual(["5"]);
    expect(result).toMatchObject({ archived: 1, split: 1, movedOn: 1 });
  });

  test("goes by the order of the events, since two can have the same time", () => {
    const result = undo(flip("2", at), harvest("2"), harvest("3"), flip("3", at, { type: "to_veg" }));
    expect(ids(result!.listed)).toEqual(["2"]);
  });

  test("rooted never changes the stage, so a later one doesn't matter", () => {
    const rooted = flip("1", at, { type: "rooted" });
    const all = [rooted, flip("2", at, { type: "rooted" }), flip("2", later, { type: "to_veg" })];
    expect(ids(sameDayToUndo(all, rooted, timeZone)!.listed)).toEqual(["2"]);
  });

  test("isn't offered if the picked batch was split or has a later stage", () => {
    expect(undo(harvest("2"), flip("1", later, { type: "dry_done" }))).toBeUndefined();
    const split = harvest("7", { splitInto: 2 });
    expect(sameDayToUndo([split, harvest("2")], split, timeZone)).toBeUndefined();
  });
});

describe("sameDayMoves (T41b)", () => {
  const timeZone = "America/New_York";
  const at = (day: number, hour = 17) => new Date(Date.UTC(2026, 11, day, hour));
  const move = (id: string, batchId: string, more: Partial<MoveOption> = {}): MoveOption => ({
    eventId: id,
    batchId,
    occurredAt: at(10),
    isEstimated: false,
    zoneId: "wrong",
    name: "Gelato #1",
    label: batchId,
    hasLaterMove: false,
    isArchived: false,
    ...more,
  });
  const picked = move("p", "b0");
  const ids = (list: MoveOption[]) => list.map((e) => e.eventId);

  test("a whole table: moves into any of its zones that day (T173)", () => {
    const all = [picked, move("m1", "b1", { zoneId: "wrong2", occurredAt: at(10, 18) }), move("m2", "b2", { zoneId: "else" }), move("m3", "b3", { zoneId: "wrong2", occurredAt: at(11) })];
    expect(ids(sameDayMoves(all, picked, timeZone, new Set(["wrong", "wrong2"])).listed)).toEqual(["m1"]);
    expect(ids(sameDayMoves(all, picked, timeZone).listed)).toEqual([]);
  });

  test("same zone on the same day; the ones saved at the same time are together", () => {
    const all = [
      picked,
      move("own", "b0", { occurredAt: at(10, 19) }),
      move("same", "b1"),
      move("later", "b2", { occurredAt: at(10, 20) }),
      move("other-zone", "b3", { zoneId: "right" }),
      move("other-day", "b4", { occurredAt: at(11) }),
      move("moved-on", "b5", { hasLaterMove: true }),
    ];
    const result = sameDayMoves(all, picked, timeZone);
    expect(ids(result.listed)).toEqual(["same", "later", "moved-on"]);
    expect(ids(result.together)).toEqual(["same", "moved-on"]);
  });

  test("one move per batch: the one at the picked time, else the latest", () => {
    const result = sameDayMoves(
      [
        move("early", "b1", { occurredAt: at(10, 14) }),
        move("same", "b1"),
        move("late", "b1", { occurredAt: at(10, 20) }),
        move("first", "b2", { occurredAt: at(10, 14) }),
        move("last", "b2", { occurredAt: at(10, 21) }),
      ],
      picked,
      timeZone,
    );
    expect(ids(result.listed)).toEqual(["same", "last"]);
  });

  test("archived batches are only counted", () => {
    const result = sameDayMoves(
      [picked, move("a", "b1", { isArchived: true }), move("ok", "b3")],
      picked,
      timeZone,
    );
    expect(ids(result.listed)).toEqual(["ok"]);
    expect(result).toMatchObject({ archived: 1 });
  });

  test("the day follows the device: late evening is still that day", () => {
    const evening = move("p", "b0", { occurredAt: at(11, 3) });
    const result = sameDayMoves([move("x", "b1", { occurredAt: at(10, 15) })], evening, timeZone);
    expect(ids(result.listed)).toEqual(["x"]);
  });
});

describe("nearby days for a harvest or dry done (T85)", () => {
  const tz = "America/New_York";
  const day = (d: number, hour = 17) => new Date(Date.UTC(2026, 10, d, hour));
  const opt = (eventId: string, batchId: string, d: number, more: Partial<StageEventOption> = {}) =>
    ({
      eventId,
      batchId,
      type: "harvested",
      occurredAt: day(d),
      isEstimated: false,
      name: "Gelato #1",
      label: batchId,
      weightGrams: null,
      isArchived: false,
      ...more,
    }) as StageEventOption;
  const picked = opt("p", "b0", 10);
  const ids = (list: StageEventOption[]) => list.map((e) => e.eventId);

  test("lists other days up to 2 away, not 3, and not the same day twice", () => {
    const result = sameDayEvents(
      [picked, opt("same", "b1", 10), opt("next", "b2", 11), opt("two", "b3", 8), opt("three", "b4", 13)],
      picked,
      tz,
    );
    expect(ids(result.goesAlong)).toEqual(["same"]);
    expect(ids(result.nearby)).toEqual(["next", "two"]);
  });

  test("an exact date goes along from an exact one, never from a guess", () => {
    const all = [opt("exact", "b1", 11), opt("guess", "b2", 11, { isEstimated: true })];
    expect(ids(sameDayEvents(all, picked, tz).nearby)).toEqual(["exact", "guess"]);
    const guessed = { ...picked, isEstimated: true };
    const result = sameDayEvents(all, guessed, tz);
    expect(ids(result.nearby)).toEqual(["guess"]);
    expect(result.nearbyStaying).toBe(1);
  });

  test("one per batch, the closest, and archived ones left out", () => {
    const result = sameDayEvents(
      [opt("far", "b1", 12), opt("close", "b1", 11), opt("archived", "b2", 11, { isArchived: true })],
      picked,
      tz,
    );
    expect(ids(result.nearby)).toEqual(["close"]);
  });

  test("a batch with it on the same day isn't listed again for a nearby one", () => {
    const result = sameDayEvents([opt("same", "b1", 10), opt("again", "b1", 11)], picked, tz);
    expect(ids(result.goesAlong)).toEqual(["same"]);
    expect(result.nearby).toEqual([]);
  });

  test("undoing it on several batches still only lists the same day", () => {
    const result = sameDayToUndo([picked, opt("same", "b1", 10), opt("next", "b2", 11)], picked, tz);
    expect(result?.listed.map((e) => e.eventId)).toEqual(["same"]);
  });

  test("only harvests and dry dones look at nearby days", () => {
    const flip = { ...picked, type: "flipped" as const };
    const result = sameDayEvents([opt("next", "b1", 11, { type: "flipped" })], flip, tz);
    expect(result.nearby).toEqual([]);
  });

  test("days apart follow the calendar, across a clock change", () => {
    // Clocks go back on Nov 1, 2026 in New York.
    const late = new Date(Date.UTC(2026, 10, 1, 3, 30)); // Oct 31, 11:30 pm
    expect(daysApart(tz, late, new Date(Date.UTC(2026, 10, 3, 4, 30)))).toBe(2); // Nov 2, 11:30 pm
    expect(daysApart(tz, late, new Date(Date.UTC(2026, 10, 3, 5, 30)))).toBe(3); // Nov 3, 12:30 am
  });
});

import { describe, expect, test } from "vitest";
import type { EventType } from "@/db/event-types";
import type { WeighedAs } from "@/db/weighed-as";
import {
  WENT_WITH_START,
  STRAIN_NOW_AUTOFLOWER,
  MOVED_BACK,
  UNDONE_WITH_HARVEST,
  UNDONE_WITH_MOVE,
  WENT_WITH_MOVE,
  WENT_WITH_HARVEST,
  isAppReason,
} from "./app-reasons";
import { activeEvents, batchStatus, carriedOver } from "./batch-status";
import { foldRuns, fixCount, timelineOf, wasZoneFixed, type TimelineBatch } from "./timeline";

const event = (id: string, type: EventType, day: number, more = {}) => ({
  id,
  type,
  zoneId: null,
  lossCount: null,
  weightGrams: null as number | null,
  weighedAs: null as WeighedAs | null,
  voidsEventId: null,
  replacesEventId: null,
  occurredAt: new Date(Date.UTC(2026, 10, day, 12)),
  isEstimated: false,
  notes: null,
  ...more,
});

const first: TimelineBatch = {
  id: "first",
  label: "First",
  logged: [
    event("cloned", "cloned", 1),
    event("wrong-veg", "to_veg", 3),
    event("loss", "loss", 4, { lossCount: 2 }),
    event("veg", "to_veg", 5),
    event("split-1", "split", 10),
    event("void", "voided", 12, { voidsEventId: "wrong-veg", notes: "Wrong day" }),
  ],
  splitInto: [{ id: "second", label: "Second", startingPlantCount: 8 }],
};
const second: TimelineBatch = {
  id: "second",
  label: "Second",
  logged: [event("move-2", "moved", 10, { zoneId: "a1" }), event("split-2", "split", 15)],
  splitFrom: first,
  splitInto: [{ id: "third", label: "Third", startingPlantCount: 4 }],
};
const third: TimelineBatch = {
  id: "third",
  label: "Third",
  logged: [event("move-3", "moved", 15, { zoneId: "a1" })],
  splitFrom: second,
};
const batches = [first, second, third];
const timeline = (batch: TimelineBatch) =>
  timelineOf(
    batch,
    (id) => batches.find((b) => b.id === id),
    (zoneId) => ({ a1: "Flower · A1", b1: "Flower · B1" })[zoneId],
  );

describe("timelineOf", () => {
  test("newest first, with a voided event in its place and why it was voided", () => {
    const { items, lossesOn } = timeline(first);
    expect(items.map((i) => i.id)).toEqual(["split-1", "veg", "loss", "wrong-veg", "cloned"]);
    expect(items.filter((i) => i.voided).map((i) => [i.id, i.voided])).toEqual([
      ["wrong-veg", expect.objectContaining({ fix: "mistake", reason: "Wrong day", isAppChange: false })],
    ]);
    expect(items[0].splitInto).toEqual(first.splitInto);
    expect(lossesOn).toEqual([]);
  });

  test("says what was fixed about each voided event", () => {
    const { items } = timeline({
      id: "fixed",
      label: "Fixed",
      logged: [
        // Has a zone from before T41, which the date fix dropped.
        event("sown", "sown", 1, { zoneId: "a1" }),
        event("sown-2", "sown", 2, { replacesEventId: "sown" }),
        event("move", "moved", 2, { zoneId: "a1" }),
        event("move-2", "moved", 2, { zoneId: "b1", replacesEventId: "move" }),
        event("move-3", "moved", 3, { zoneId: "b1", replacesEventId: "move-2" }),
        // Its date was fixed, and then it turned out it never happened.
        event("flip", "flipped", 5),
        event("flip-2", "flipped", 6, { replacesEventId: "flip" }),
        // Its strain turned out to be an autoflower.
        event("auto", "flipped", 7),
        event("auto-2", "flowering", 7, { replacesEventId: "auto" }),
        ...["auto", "sown", "move", "move-2", "flip", "flip-2"].map((id) =>
          event(`void-${id}`, "voided", 9, { voidsEventId: id, notes: `Why ${id}` }),
        ),
      ],
    });
    expect(items.map((i) => [i.id, i.voided?.fix, i.voided?.reason])).toEqual([
      ["auto-2", undefined, undefined],
      ["auto", "type", "Why auto"],
      ["flip-2", "mistake", "Why flip-2"],
      ["flip", "date", "Why flip"],
      ["move-3", undefined, undefined],
      ["move-2", "date", "Why move-2"],
      ["move", "zone", "Why move"],
      ["sown-2", undefined, undefined],
      ["sown", "date", "Why sown"],
    ]);
    // After two fixes, each says what came right after it.
    const became = (id: string) => items.find((i) => i.id === id)?.voided?.replacement;
    expect(became("move")).toMatchObject({ zoneName: "Flower · B1", occurredAt: event("", "moved", 2).occurredAt });
    expect(became("move-2")).toMatchObject({ zoneName: "Flower · B1", occurredAt: event("", "moved", 3).occurredAt });
    expect(became("sown")).toMatchObject({ zoneName: undefined });
    expect(became("auto")).toMatchObject({ type: "flowering" });
    expect(became("flip-2")).toBeUndefined();
  });

  test("a changed watering says what was changed, and another date is only a date (T283)", () => {
    const watering = (id: string) => ({ id, recipeId: null, amount: 20, unit: "gal" as const, measuredAs: "total" as const, ec: null, ph: null, runoffEc: null, runoffPh: null, runoffPercent: null, batches: 2 });
    const fixOf = (day: number, id: string) =>
      timeline({
        id: "watered",
        label: "Watered",
        logged: [
          event("old", "watered", 2, { watering: watering("w1") }),
          event("new", "watered", day, { watering: watering(id), replacesEventId: "old" }),
          event("void", "voided", 9, { voidsEventId: "old" }),
        ],
      }).items.find((i) => i.id === "old")?.voided?.fix;
    expect(fixOf(2, "w2")).toBe("details");
    expect(fixOf(3, "w1")).toBe("date");
  });

  test("a note shows its text, also from before a split and after its date was fixed", () => {
    const original: TimelineBatch = {
      id: "original",
      label: "Original",
      logged: [
        event("note", "note", 2, { notes: "Leaves look pale" }),
        event("note-2", "note", 3, { notes: "Leaves look pale", replacesEventId: "note" }),
        event("split", "split", 4),
        event("void", "voided", 9, { voidsEventId: "note" }),
      ],
    };
    const part: TimelineBatch = { id: "part", label: "Part", logged: [], splitFrom: original };
    const notes = (batch: TimelineBatch) =>
      timelineOf(batch, () => original, () => undefined)
        .items.filter((i) => i.type === "note")
        .map((i) => [i.id, i.notes, i.voided?.fix, i.loggedOn?.label]);
    expect(notes(original)).toEqual([
      ["note-2", "Leaves look pale", undefined, undefined],
      ["note", "Leaves look pale", "date", undefined],
    ]);
    expect(notes(part)).toEqual([["note-2", "Leaves look pale", undefined, "Original"]]);
  });

  test("a batch split off twice shows where each event was logged", () => {
    const { items, lossesOn } = timeline(third);
    expect(items.map((i) => [i.id, i.loggedOn?.label])).toEqual([
      ["move-3", undefined],
      ["split-2", "Second"],
      ["move-2", "Second"],
      ["split-1", "First"],
      ["veg", "First"],
      ["cloned", "First"],
    ]);
    expect(items[0].zoneName).toBe("Flower · A1");
    expect(items[1].splitInto).toBeUndefined();
    expect(lossesOn).toEqual([{ id: "first", label: "First" }]);
  });

  test("an edit shows on its own batch, not on the ones split from it", () => {
    const edited = { ...first, logged: [...first.logged, event("edit", "edited", 13)] };
    const ids = (batch: TimelineBatch) =>
      timelineOf(batch, () => edited, () => undefined).items.map((i) => i.id);
    expect(ids(edited)[0]).toBe("edit");
    expect(ids(second)).not.toContain("edit");
  });

  test("a weight fix says Weight changed, and a date fix that kept the weight says Date changed", () => {
    const harvested: TimelineBatch = {
      id: "h",
      label: "H",
      logged: [
        event("harvest", "harvested", 20),
        event("weighed", "harvested", 20, {
          replacesEventId: "harvest",
          weightGrams: 452.5,
          weighedAs: "whole_plant",
        }),
        event("void-1", "voided", 21, { voidsEventId: "harvest" }),
        event("moved-day", "harvested", 19, {
          replacesEventId: "weighed",
          weightGrams: 452.5,
          weighedAs: "whole_plant",
        }),
        event("void-2", "voided", 22, { voidsEventId: "weighed" }),
        // Only how it was weighed changed.
        event("leaves-off", "harvested", 19, {
          replacesEventId: "moved-day",
          weightGrams: 452.5,
          weighedAs: "fan_leaves_off",
        }),
        event("void-3", "voided", 23, { voidsEventId: "moved-day" }),
      ],
    };
    const items = timelineOf(harvested, () => undefined, () => undefined).items;
    expect(items.map((i) => [i.id, i.weightGrams, i.weighedAs, i.voided?.fix])).toEqual([
      ["leaves-off", 452.5, "fan_leaves_off", undefined],
      ["moved-day", 452.5, "whole_plant", "weight"],
      ["weighed", 452.5, "whole_plant", "date"],
      ["harvest", null, null, "weight"],
    ]);
  });
});

describe("what a note's fix was (T58)", () => {
  const GUESS = "Estimated as 3 days before 2026-11-20.";
  const fixOf = (from: ReturnType<typeof event>, to: ReturnType<typeof event> | undefined) => {
    const logged = [
      event("cloned", "cloned", 1),
      from,
      event("void", "voided", 20, { voidsEventId: from.id }),
      ...(to ? [{ ...to, replacesEventId: from.id }] : []),
    ];
    const batch: TimelineBatch = { id: "b", label: "B", logged };
    return timelineOf(batch, () => undefined, () => undefined).items.find((i) => i.id === from.id)
      ?.voided?.fix;
  };

  test("new text is a text fix, also on a guessed note whose guess line stays", () => {
    expect(fixOf(event("n", "note", 5, { notes: "Gnats" }), event("n2", "note", 5, { notes: "Fungus gnats" }))).toBe("text");
    expect(
      fixOf(
        event("n", "note", 5, { notes: `Gnats\n${GUESS}`, isEstimated: true }),
        event("n2", "note", 5, { notes: `Fungus gnats\n${GUESS}`, isEstimated: true }),
      ),
    ).toBe("text");
  });

  test("a date fix that only drops the guess line is still a date fix", () => {
    expect(
      fixOf(
        event("n", "note", 5, { notes: `Gnats\n${GUESS}`, isEstimated: true }),
        event("n2", "note", 6, { notes: "Gnats" }),
      ),
    ).toBe("date");
  });

  test("new notes on a flip or move are a text fix, a date fix on one still a date fix (T163)", () => {
    expect(fixOf(event("f", "flipped", 5), event("f2", "flipped", 5, { notes: "Under 12/12" }))).toBe("text");
    expect(
      fixOf(
        event("m", "moved", 5, { zoneId: "a1", notes: "Tent 2" }),
        event("m2", "moved", 5, { zoneId: "a1", notes: null }),
      ),
    ).toBe("text");
    expect(
      fixOf(event("f", "flipped", 5, { notes: "12/12" }), event("f2", "flipped", 7, { notes: "12/12" })),
    ).toBe("date");
  });

  test("other text on another date is a date fix, like old date fixes that dropped some (T163)", () => {
    expect(
      fixOf(event("f", "flipped", 5, { notes: "12/12" }), event("f2", "flipped", 7, { notes: null })),
    ).toBe("date");
  });

  test("a fix with no link is still a mistake, and another kind of event still says so", () => {
    expect(fixOf(event("n", "note", 5, { notes: "Gnats" }), undefined)).toBe("mistake");
    expect(fixOf(event("f", "flipped", 5), event("f2", "flowering", 5))).toBe("type");
  });
});

describe("counting the grower's own fixes (T54)", () => {
  const items = (logged: ReturnType<typeof event>[]) =>
    timelineOf({ id: "b", label: "B", logged }, () => undefined, () => undefined).items;

  test("a start fix that took the first move along counts as 1, and the move still shows", () => {
    const list = items([
      event("seed", "sown", 1),
      event("move", "moved", 1, { zoneId: "a1" }),
      event("void-seed", "voided", 9, { voidsEventId: "seed", notes: "Typo" }),
      event("void-move", "voided", 9, { voidsEventId: "move", notes: WENT_WITH_START }),
      event("seed2", "sown", 2, { replacesEventId: "seed" }),
      event("move2", "moved", 2, { zoneId: "a1", replacesEventId: "move" }),
    ]);
    expect(fixCount(list)).toBe(1);
    expect(list.find((i) => i.id === "move")?.voided?.isAppChange).toBe(true);
  });

  test("changes made along with a strain or a moved-back start don't count", () => {
    const list = items([
      event("seed", "sown", 3, { isEstimated: true }),
      event("flip", "flipped", 5),
      event("void-seed", "voided", 9, { voidsEventId: "seed", notes: MOVED_BACK }),
      event("void-flip", "voided", 9, { voidsEventId: "flip", notes: STRAIN_NOW_AUTOFLOWER }),
      event("seed2", "sown", 1, { isEstimated: true, replacesEventId: "seed" }),
      event("flower", "flowering", 5, { replacesEventId: "flip" }),
    ]);
    expect(list.filter((i) => i.voided)).toHaveLength(2);
    expect(fixCount(list)).toBe(0);
  });

  test("a void with no reason, like Unarchive or Undo split, is the grower's", () => {
    expect(isAppReason(null)).toBe(false);
    expect(isAppReason("Wrong day")).toBe(false);
    // A harvest's move that went along or was undone with it (T154) is the app's.
    expect(isAppReason(WENT_WITH_HARVEST)).toBe(true);
    expect(isAppReason(UNDONE_WITH_HARVEST)).toBe(true);
    expect(isAppReason(WENT_WITH_MOVE)).toBe(true);
    expect(isAppReason(UNDONE_WITH_MOVE)).toBe(true);
    const list = items([
      event("seed", "sown", 1),
      event("archive", "archived", 5),
      event("void", "voided", 6, { voidsEventId: "archive" }),
    ]);
    expect(fixCount(list)).toBe(1);
  });
});

describe("a note whose text was fixed says so (T164)", () => {
  const GUESS = "Estimated as 3 days before 2026-11-20.";
  const editedOf = (logged: ReturnType<typeof event>[], id: string) =>
    timelineOf({ id: "b", label: "B", logged }, () => undefined, () => undefined).items.find(
      (i) => i.id === id,
    );
  const start = event("seed", "sown", 1);

  test("a text fix marks the new note, not the old one", () => {
    const logged = [
      start,
      event("n1", "note", 5, { notes: "Gnats" }),
      event("v1", "voided", 6, { voidsEventId: "n1" }),
      event("n2", "note", 5, { notes: "Fungus gnats", replacesEventId: "n1" }),
    ];
    expect(editedOf(logged, "n2")?.isEdited).toBe(true);
    expect(editedOf(logged, "n1")?.isEdited).toBeUndefined();
  });

  test("a date fix alone doesn't, nor a guessed date made exact", () => {
    expect(
      editedOf(
        [
          start,
          event("n1", "note", 5, { notes: "Gnats" }),
          event("v1", "voided", 6, { voidsEventId: "n1" }),
          event("n2", "note", 4, { notes: "Gnats", replacesEventId: "n1" }),
        ],
        "n2",
      )?.isEdited,
    ).toBeUndefined();
    expect(
      editedOf(
        [
          start,
          event("n1", "note", 5, { notes: `Gnats\n${GUESS}`, isEstimated: true }),
          event("v1", "voided", 6, { voidsEventId: "n1" }),
          event("n2", "note", 5, { notes: "Gnats", replacesEventId: "n1" }),
        ],
        "n2",
      )?.isEdited,
    ).toBeUndefined();
  });

  test("a move whose notes were fixed says edited too (T163)", () => {
    const logged = [
      start,
      event("m1", "moved", 1, { zoneId: "a1", notes: "Tent" }),
      event("v1", "voided", 6, { voidsEventId: "m1" }),
      event("m2", "moved", 1, { zoneId: "a1", notes: "Tent 2", replacesEventId: "m1" }),
    ];
    expect(editedOf(logged, "m2")?.isEdited).toBe(true);
  });

  test("a text fix, then a date fix, still says edited", () => {
    const logged = [
      start,
      event("n1", "note", 5, { notes: "Gnats" }),
      event("v1", "voided", 6, { voidsEventId: "n1" }),
      event("n2", "note", 5, { notes: "Fungus gnats", replacesEventId: "n1" }),
      event("v2", "voided", 7, { voidsEventId: "n2" }),
      event("n3", "note", 3, { notes: "Fungus gnats", replacesEventId: "n2" }),
    ];
    expect(editedOf(logged, "n3")?.isEdited).toBe(true);
  });

  test("a note fixed on the original after a split shows edited on the new batch", () => {
    const original: TimelineBatch = {
      id: "o",
      label: "O",
      logged: [
        start,
        event("n1", "note", 5, { notes: "Gnats" }),
        event("split", "split", 8),
        event("v1", "voided", 9, { voidsEventId: "n1" }),
        event("n2", "note", 5, { notes: "Fungus gnats", replacesEventId: "n1" }),
      ],
      splitInto: [{ id: "c", label: "C", startingPlantCount: 2 }],
    };
    const child: TimelineBatch = { id: "c", label: "C", logged: [], splitFrom: original };
    const items = timelineOf(child, (id) => (id === "o" ? original : undefined), () => undefined).items;
    expect(items.find((i) => i.id === "n2")?.isEdited).toBe(true);
  });
});

describe("a zone fixed on a split original (T51)", () => {
  // The original moved to the wrong zone on day 2, was split on day 8 into a child, and the child
  // into a grandchild on day 9. Each new batch logged its own move at its split.
  const original: TimelineBatch = {
    id: "o",
    label: "O",
    logged: [
      event("seed", "sown", 1),
      event("m1", "moved", 2, { zoneId: "wrong" }),
      event("split", "split", 8),
      event("v1", "voided", 10, { voidsEventId: "m1" }),
      event("m2", "moved", 2, { zoneId: "right", replacesEventId: "m1" }),
    ],
    splitInto: [{ id: "c", label: "C", startingPlantCount: 2 }],
  };
  const child: TimelineBatch = {
    id: "c",
    label: "C",
    logged: [event("c-move", "moved", 8, { zoneId: "tent" }), event("c-split", "split", 9)],
    splitFrom: original,
    splitInto: [{ id: "g", label: "G", startingPlantCount: 1 }],
  };
  const grandchild: TimelineBatch = {
    id: "g",
    label: "G",
    logged: [event("g-move", "moved", 9, { zoneId: "rack" })],
    splitFrom: child,
  };
  const byId = (id: string) => ({ o: original, c: child, g: grandchild })[id];
  const names = (zoneId: string) => zoneId.toUpperCase();

  test("the new batches show the right zone in their history, not the wrong one", () => {
    for (const batch of [child, grandchild]) {
      const items = timelineOf(batch, byId, names).items;
      expect(items.find((i) => i.id === "m2")?.zoneName).toBe("RIGHT");
      expect(items.some((i) => i.id === "m1")).toBe(false);
      // The fix was made on the original: its void only shows there, so it isn't counted here.
      expect(fixCount(items)).toBe(0);
    }
    expect(fixCount(timelineOf(original, byId, names).items)).toBe(1);
  });

  test("where the new batches are now doesn't change", () => {
    const carried = carriedOver(activeEvents(original.logged));
    const childHistory = [...carried, ...activeEvents(child.logged)];
    const grandHistory = [...carriedOver(childHistory), ...activeEvents(grandchild.logged)];
    expect(batchStatus(2, childHistory).zoneId).toBe("tent");
    expect(batchStatus(1, grandHistory).zoneId).toBe("rack");
    expect(grandHistory.filter((e) => e.type === "moved").map((e) => e.zoneId)).toEqual([
      "right",
      "tent",
      "rack",
    ]);
  });
});

describe("when a fix was made (T53)", () => {
  const at = (day: number, hour: number) => new Date(Date.UTC(2026, 11, day, hour));
  test("each fixed row has its own void's time, also when fixed twice", () => {
    const logged = [
      event("seed", "sown", 1),
      event("f1", "flipped", 5),
      { ...event("v1", "voided", 9, { voidsEventId: "f1" }), occurredAt: at(9, 15) },
      event("f2", "flipped", 6, { replacesEventId: "f1" }),
      { ...event("v2", "voided", 12, { voidsEventId: "f2", notes: WENT_WITH_START }), occurredAt: at(12, 8) },
      event("f3", "flipped", 7, { replacesEventId: "f2" }),
    ];
    const items = timelineOf({ id: "b", label: "B", logged }, () => undefined, () => undefined).items;
    const byId = (id: string) => items.find((i) => i.id === id)?.voided;
    expect(byId("f1")?.at).toEqual(at(9, 15));
    expect(byId("f2")?.at).toEqual(at(12, 8));
    expect(byId("f2")?.isAppChange).toBe(true);
    expect(byId("f3")).toBeUndefined();
  });
});

describe("notes added to (T172)", () => {
  const voidedOf = (from: ReturnType<typeof event>, to: ReturnType<typeof event>) => {
    const logged = [
      event("cloned", "cloned", 1),
      from,
      event("void", "voided", 20, { voidsEventId: from.id }),
      { ...to, replacesEventId: from.id },
    ];
    const batch: TimelineBatch = { id: "b", label: "B", logged };
    return timelineOf(batch, () => undefined, () => undefined).items.find((i) => i.id === from.id)
      ?.voided;
  };

  test("text added under the notes is marked as an addition, still a text fix", () => {
    const voided = voidedOf(
      event("f", "flipped", 5, { notes: "Defoliated" }),
      event("f2", "flipped", 5, { notes: "Defoliated\nDec 8: took it well" }),
    );
    expect(voided?.fix).toBe("text");
    expect(voided?.isAddedTo).toBe(true);
  });

  test("changed notes, or a date fix, aren't an addition", () => {
    expect(
      voidedOf(
        event("f", "flipped", 5, { notes: "Defoliated" }),
        event("f2", "flipped", 5, { notes: "Defoliated lightly" }),
      )?.isAddedTo,
    ).toBeUndefined();
    expect(
      voidedOf(
        event("f", "flipped", 5, { notes: "Defoliated" }),
        event("f2", "flipped", 7, { notes: "Defoliated\nmore" }),
      )?.isAddedTo,
    ).toBeUndefined();
  });

  test("a Wrong notes fix that only adds a line is called an addition too", () => {
    // Nothing tells the two apart, and it's what happened to the notes.
    expect(
      voidedOf(
        event("n", "note", 5, { notes: "Gnats" }),
        event("n2", "note", 5, { notes: "Gnats\nSprayed" }),
      )?.isAddedTo,
    ).toBe(true);
  });
});

describe("wasZoneFixed (T198)", () => {
  const byId = (logged: TimelineBatch["logged"]) => new Map(logged.map((e) => [e.id, e]));
  const wrong = event("m1", "moved", 5, { zoneId: "wrong" });
  const right = event("m2", "moved", 5, { zoneId: "right", replacesEventId: "m1" });

  test("is true after a zone fix, also if the date was fixed since", () => {
    const redated = event("m3", "moved", 6, { zoneId: "right", replacesEventId: "m2" });
    const logged = byId([wrong, right, redated]);
    expect(wasZoneFixed(right, logged)).toBe(true);
    expect(wasZoneFixed(redated, logged)).toBe(true);
    expect(wasZoneFixed(wrong, logged)).toBe(false);
  });

  test("is false when only the date was fixed", () => {
    const redated = event("m2", "moved", 6, { zoneId: "wrong", replacesEventId: "m1" });
    expect(wasZoneFixed(redated, byId([wrong, redated]))).toBe(false);
  });
});

describe("tags on a note (T61)", () => {
  const names = new Map([["p", "Pest"], ["f", "Feeding"], ["h", "Hidden one"]]);
  const fixed = (before: object, after: object) => {
    const batch: TimelineBatch = {
      id: "tagged",
      label: "Tagged",
      logged: [
        event("old", "note", 3, { notes: "Thrips", ...before }),
        event("void", "voided", 9, { voidsEventId: "old" }),
        event("new", "note", 3, { notes: "Thrips", replacesEventId: "old", ...after }),
      ],
    };
    const { items } = timelineOf(batch, () => undefined, () => undefined, names);
    return { now: items.find((i) => i.id === "new"), old: items.find((i) => i.id === "old")?.voided };
  };

  test("show by name", () => {
    expect(fixed({ tagIds: ["p"] }, { tagIds: ["p", "f"] }).now?.tags?.map((t) => t.name)).toEqual(["Feeding", "Pest"]);
  });
  test("a tag fix says what they are now, and isn't a text fix", () => {
    const { now, old } = fixed({ tagIds: ["p"] }, { tagIds: ["p", "f"] });
    expect(old?.fix).toBe("tags");
    expect(old?.replacement?.tags).toEqual(["Feeding", "Pest"]);
    expect(now?.isEdited).toBeUndefined();
  });
  test("the same tags in another order aren't a tag fix", () => {
    expect(fixed({ tagIds: ["p", "f"] }, { tagIds: ["f", "p"] }).old?.fix).toBe("date");
  });
  test("a text or date fix stays one, also if older code dropped the tags", () => {
    expect(fixed({ tagIds: ["p"] }, { notes: "Gnats", tagIds: ["p"] }).old?.fix).toBe("text");
    const moved = { occurredAt: new Date(Date.UTC(2026, 10, 4, 12)) };
    expect(fixed({ tagIds: ["p"] }, { ...moved, tagIds: ["p"] }).old?.fix).toBe("date");
    expect(fixed({ tagIds: ["p"] }, moved).old?.fix).toBe("date");
  });
});

describe("foldRuns", () => {
  const items = (types: string) =>
    [...types].map((t, i) => ({
      id: String(i), type: t === "w" || t === "n" ? "watered" : t === "m" ? "moved" : "jar", occurredAt: new Date(0),
      notes: t === "n" ? "Dry" : null, title: { j: 'Jar "1", opened', f: 'Jar "1", filled, 5 g (0.18 oz)', e: 'Jar "1", emptied' }[t],
    })) as unknown as Parameters<typeof foldRuns>[0];
  const sizes = (types: string, apart: string[] = []) => foldRuns(items(types), (item) => apart.includes(item.id)).map((r) => r.length);

  test("folds three or more of the same in a row, never one with notes or a jar filled or emptied", () => {
    expect(sizes("wwwmww")).toEqual([3, 1, 1, 1]);
    expect(sizes("wwwjjj")).toEqual([3, 3]);
    expect(sizes("wwwnww")).toEqual([3, 1, 1, 1]);
    expect(sizes("jjjfjjj")).toEqual([3, 1, 3]);
    expect(sizes("jjjejjj")).toEqual([3, 1, 3]);
  });

  test("breaks where a photo shows", () => {
    expect(sizes("wwwwww", ["3"])).toEqual([3, 3]);
  });
});

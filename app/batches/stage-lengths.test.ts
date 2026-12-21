import { describe, expect, test } from "vitest";
import type { EventType } from "@/db/event-types";
import { activeEvents, carriedOver } from "./batch-status";
import { ageDays } from "./batch-view";
import { ageOf, rooting, stageLengths, totalDays } from "./stage-lengths";

const timeZone = "America/New_York";
const on = (today: string) => ({ today, timeZone });

/** An event on a past day, which the app saves as noon UTC. With a guess, its date is estimated. */
const event = (type: EventType, when: string, guess: string | null = null) => ({
  type,
  occurredAt: new Date(when.includes("T") ? when : `${when}T12:00:00Z`),
  isEstimated: guess !== null,
  notes: guess,
});
const GUESS = "Estimated as 5 weeks before 2026-12-06.";
const UNKNOWN = "Start date unknown.";

const cloned = event("cloned", "2026-10-01");
const veg = event("to_veg", "2026-10-20");
const flipped = event("flipped", "2026-11-25");

/** Each row as [stages, days, is it over, estimated]. */
const rows = (events: ReturnType<typeof event>[], today = "2026-12-16") =>
  stageLengths(events, on(today)).map((r) => [
    r.stages.join("+"),
    r.days,
    r.endedAt !== undefined,
    r.isEstimated,
  ]);

describe("stageLengths", () => {
  test("a finished stage is a length, and the current one is today's day number", () => {
    expect(rows([cloned, event("moved", "2026-10-05"), veg, flipped])).toEqual([
      ["Clone", 19, true, false],
      ["Veg", 36, true, false],
      ["Flower", 22, false, false],
    ]);
  });

  test("a stage that was never logged is combined with the one before it", () => {
    expect(rows([cloned, flipped])).toEqual([
      ["Clone+Veg", 55, true, false],
      ["Flower", 22, false, false],
    ]);
    expect(rows([veg, event("harvested", "2026-12-10")])[0]).toEqual(["Veg+Flower", 51, true, false]);
    expect(rows([flipped, event("dry_done", "2026-12-10")])).toEqual([
      ["Flower+Drying", 15, true, false],
    ]);
  });

  test("an unknown start has no days, also when combined", () => {
    const unknown = event("cloned", "2026-10-20", UNKNOWN);
    expect(rows([unknown, veg])[0]).toEqual(["Clone", undefined, true, false]);
    expect(rows([unknown, flipped])[0]).toEqual(["Clone+Veg", undefined, true, false]);
    // Its end still has a date, which can be a guess too.
    const guessed = event("to_veg", "2026-11-01", GUESS);
    expect(rows([unknown, guessed])[0]).toEqual(["Clone", undefined, true, true]);
  });

  test("estimated if either end is a guess", () => {
    const guessed = event("to_veg", "2026-10-20", GUESS);
    expect(rows([cloned, guessed, flipped]).map((r) => r[3])).toEqual([true, true, false]);
  });

  test("going back to veg gets its own row", () => {
    expect(rows([veg, flipped, event("to_veg", "2026-12-01")])).toEqual([
      ["Veg", 36, true, false],
      ["Flower", 6, true, false],
      ["Veg", 16, false, false],
    ]);
  });

  test("dried and archived only end the stage before them", () => {
    expect(rows([veg, event("archived", "2026-11-01")])).toEqual([["Veg", 12, true, false]]);
    expect(
      rows([flipped, event("harvested", "2026-12-01"), event("dry_done", "2026-12-11")]),
    ).toEqual([
      ["Flower", 6, true, false],
      ["Drying", 10, true, false],
    ]);
  });

  test("an autoflower starts flower by itself", () => {
    expect(rows([event("sown", "2026-10-01"), veg, event("flowering", "2026-11-25")])).toEqual([
      ["Seedling", 19, true, false],
      ["Veg", 36, true, false],
      ["Flower", 22, false, false],
    ]);
  });

  test("a split stops the original's days, and the new batches carry on", () => {
    const original = [cloned, veg, flipped, event("split", "2026-12-01")];
    expect(rows(original).at(-1)).toEqual(["Flower", 6, true, false]);
    expect(rows(carriedOver(original)).at(-1)).toEqual(["Flower", 22, false, false]);
    // Split again: the second original has both histories, and stops at its own split.
    const second = [...carriedOver(original), event("split", "2026-12-05")];
    expect(rows(second).at(-1)).toEqual(["Flower", 10, true, false]);
  });

  test("a voided flip is ignored", () => {
    const stored = [cloned, veg, flipped].map((e) => ({
      ...e,
      id: e.type as string,
      voidsEventId: null as string | null,
    }));
    const voided = { ...event("voided", "2026-12-01"), id: "void", voidsEventId: "flipped" };
    expect(rows(activeEvents([...stored, voided])).at(-1)).toEqual(["Veg", 58, false, false]);
  });

  test("late in the evening counts as that day on the device", () => {
    // 9 pm on the 25th in New York, already the 26th in UTC.
    expect(rows([veg, event("flipped", "2026-11-26T02:00:00Z")])[0][1]).toBe(36);
  });
});

describe("totalDays", () => {
  const total = (events: ReturnType<typeof event>[]) => {
    const { days, isEstimated, endedAt } = totalDays(events, on("2026-12-16"))!;
    return [days, endedAt !== undefined, isEstimated];
  };

  test("is today's day number while it's growing", () => {
    expect(total([cloned, veg, flipped])).toEqual([77, false, false]);
    expect(total([event("sown", "2026-10-01", GUESS)])).toEqual([77, false, true]);
  });

  test("stops at harvest, or at a split or archive before that", () => {
    const harvested = event("harvested", "2026-12-01");
    expect(total([cloned, veg, flipped, harvested])).toEqual([61, true, false]);
    expect(
      total([cloned, flipped, harvested, event("dry_done", "2026-12-10"), event("archived", "2026-12-12")]),
    ).toEqual([61, true, false]);
    expect(total([cloned, veg, event("split", "2026-11-01")])).toEqual([31, true, false]);
    expect(total([cloned, veg, event("archived", "2026-11-01")])).toEqual([31, true, false]);
    // Split while drying: it had already stopped.
    expect(total([cloned, flipped, harvested, event("split", "2026-12-05")])).toEqual([61, true, false]);
  });

  test("keeps going if it went back to growing after a harvest", () => {
    expect(total([cloned, flipped, event("harvested", "2026-12-01"), event("to_veg", "2026-12-02")])).toEqual(
      [77, false, false],
    );
  });

  test("has no days if the start is unknown", () => {
    expect(total([event("cloned", "2026-10-20", UNKNOWN), veg])).toEqual([undefined, false, false]);
  });
});

describe("ageOf", () => {
  test("gives the Batches page the same days as the batch's page", () => {
    const harvested = event("harvested", "2026-12-01");
    for (const events of [
      [cloned, veg, flipped],
      [event("sown", "2026-10-01", GUESS)],
      [cloned, veg, flipped, harvested, event("dry_done", "2026-12-10")],
      [cloned, flipped, event("dry_done", "2026-12-10")],
      [cloned, flipped, harvested, event("to_veg", "2026-12-02")],
      [event("cloned", "2026-10-20", UNKNOWN), veg],
    ]) {
      const total = totalDays(events, on("2026-12-16"))!;
      const age = ageOf(events)!;
      expect(ageDays(age, on("2026-12-16"))).toBe(total.days);
      expect(age.endedAt).toEqual(total.endedAt);
      if (total.days !== undefined) expect(age.isEstimated).toBe(total.isEstimated);
    }
    expect(ageOf([])).toBeUndefined();
  });
});

describe("rooting", () => {
  const status = (...events: ReturnType<typeof event>[]) => rooting(events, timeZone);

  test("days to root, unless the clone date is unknown", () => {
    const rooted = event("rooted", "2026-10-11");
    expect(status(cloned, rooted)).toEqual({ status: "rooted", days: 10, isEstimated: false });
    expect(status(cloned, event("rooted", "2026-10-11", GUESS))?.isEstimated).toBe(true);
    expect(status(event("cloned", "2026-10-11", UNKNOWN), rooted)?.days).toBeUndefined();
  });

  test("says why there are none", () => {
    expect(status(cloned)?.status).toBe("not yet");
    expect(status(cloned, veg)?.status).toBe("not logged");
    expect(status(cloned, event("archived", "2026-10-11"))?.status).toBe("not rooted");
    expect(status(cloned, event("split", "2026-10-11"))?.status).toBe("not rooted");
    expect(status(event("sown", "2026-10-01"))).toBeUndefined();
  });
});

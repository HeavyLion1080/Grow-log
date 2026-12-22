import { describe, expect, test } from "vitest";
import type { EventType } from "@/db/event-types";
import {
  archivedFixBlocker,
  archivedFixChoices,
  batchStatus,
  dateFixBlocker,
  isArchivedBatch,
  isCurrent,
  voidBlocker,
} from "./batch-status";

const types = (...list: EventType[]) => list.map((type) => ({ type }));

describe("notes", () => {
  test("can be voided and get another date, also after a split", () => {
    for (const own of [types("sown", "moved", "note"), types("sown", "moved", "note", "split")]) {
      expect(voidBlocker("note", own)).toBeUndefined();
      expect(dateFixBlocker("note", own)).toBeUndefined();
    }
  });

  test("moves and losses still can't after a split", () => {
    const own = types("sown", "moved", "moved", "loss", "note", "split");
    expect(voidBlocker("moved", own)).toBeDefined();
    expect(voidBlocker("loss", own)).toBeDefined();
  });

  test("don't change where a batch stands", () => {
    const event = (type: EventType, zoneId: string | null = null, lossCount: number | null = null) => ({
      type,
      zoneId,
      lossCount,
    });
    const own = [event("cloned"), event("moved", "a1"), event("rooted"), event("loss", null, 2)];
    expect(batchStatus(10, [...own, event("note")])).toEqual(batchStatus(10, own));
  });
});

describe("isCurrent and isArchivedBatch", () => {
  const batch = { isSplitUndone: false, stage: "Veg" as const };
  test("a growing or drying batch is current", () => {
    expect(isCurrent(batch)).toBe(true);
    expect(isCurrent({ ...batch, stage: "Drying" })).toBe(true);
    expect(isArchivedBatch(batch)).toBe(false);
  });
  test("an archived batch isn't current", () => {
    expect(isCurrent({ ...batch, stage: "Archived" })).toBe(false);
    expect(isArchivedBatch({ ...batch, stage: "Archived" })).toBe(true);
  });
  test("a split original and a batch from an undone split are neither", () => {
    for (const b of [
      { ...batch, splitInto: [] },
      { ...batch, isSplitUndone: true },
      { ...batch, stage: "Archived" as const, splitInto: [] },
    ]) {
      expect(isCurrent(b)).toBe(false);
      expect(isArchivedBatch(b)).toBe(false);
    }
  });
});

describe("fixes on an archived batch (T158)", () => {
  test("only its notes can be fixed", () => {
    expect(archivedFixBlocker("note", "Archived")).toBeUndefined();
    for (const type of ["sown", "moved", "harvested", "dry_done", "loss", "archived"] as EventType[]) {
      expect(archivedFixBlocker(type, "Archived")).toMatch(/only its notes/);
    }
  });

  test("anything can be fixed on a batch that isn't archived, as before", () => {
    expect(archivedFixBlocker("harvested", "Dried")).toBeUndefined();
    expect(archivedFixBlocker("moved", undefined)).toBeUndefined();
  });

  test("lists its notes only, never the archive, edits or stage events", () => {
    const choices = (["archived", "note", "edited", "dry_done", "note", "moved"] as EventType[]).map(
      (type, i) => ({ id: String(i), type }),
    );
    expect(archivedFixChoices(choices).map((c) => c.id)).toEqual(["1", "4"]);
  });
});

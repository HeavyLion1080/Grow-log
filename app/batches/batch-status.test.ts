import { describe, expect, test } from "vitest";
import type { EventType } from "@/db/event-types";
import {
  archivedFixBlocker,
  archivedFixChoices,
  batchStatus,
  carriedOver,
  dateFixBlocker,
  isArchivedBatch,
  isCurrent,
  textFixBlocker,
  voidBlocker,
} from "./batch-status";

const types = (...list: EventType[]) => list.map((type) => ({ type }));

describe("herms (T124)", () => {
  test("never change the stage, zone or plant count, and carry over a split", () => {
    const event = (type: EventType) => ({ type, zoneId: type === "moved" ? "a1" : null, lossCount: null });
    const own = [event("sown"), event("moved")];
    expect(batchStatus(10, [...own, event("herm")])).toEqual(batchStatus(10, own));
    expect(carriedOver([...own, event("herm")]).map((e) => e.type)).toContain("herm");
  });

  test("can be fixed after a split and on an archived batch, like a note", () => {
    expect(voidBlocker("herm", types("sown", "moved", "herm", "split"))).toBeUndefined();
    expect(archivedFixBlocker("herm", "Archived")).toBeUndefined();
    expect(archivedFixChoices(types("herm", "moved")).map((e) => e.type)).toEqual(["herm"]);
  });
});

test("heights, first pistils and sprout dates change nothing, and can always be fixed (T25, T25b, T50)", () => {
  for (const type of ["height", "first_pistils", "sprouted"] as const) {
    const event = (t: EventType) => ({ type: t, zoneId: t === "moved" ? "a1" : null, lossCount: null });
    const own = [event("sown"), event("moved"), event("to_veg")];
    expect(batchStatus(3, [...own, event(type)])).toEqual(batchStatus(3, own));
    expect(carriedOver([event(type)])).toHaveLength(1);
    expect(voidBlocker(type, types("sown", "moved", type, "split"))).toBeUndefined();
    expect(archivedFixBlocker(type, "Archived")).toBeUndefined();
  }
});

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

describe("fixes on an archived batch (T158, T162)", () => {
  test("its notes can be fixed any way", () => {
    expect(archivedFixBlocker("note", "Archived")).toBeUndefined();
    expect(archivedFixBlocker("note", "Archived", "weight")).toBeUndefined();
  });

  test("a harvest or dry done can only get another weight", () => {
    expect(archivedFixBlocker("harvested", "Archived", "weight")).toBeUndefined();
    expect(archivedFixBlocker("dry_done", "Archived", "weight")).toBeUndefined();
    expect(archivedFixBlocker("harvested", "Archived")).toMatch(/only its weight/);
  });

  test("nothing else, also not by Wrong weight", () => {
    for (const type of ["sown", "moved", "loss", "archived", "flipped"] as EventType[]) {
      expect(archivedFixBlocker(type, "Archived")).toMatch(/only its notes, weights and/);
      expect(archivedFixBlocker(type, "Archived", "weight")).toMatch(/only its notes, weights and/);
    }
  });

  test("says where the Unarchive button is (T207)", () => {
    for (const type of ["harvested", "moved"] as EventType[]) {
      expect(archivedFixBlocker(type, "Archived")).toMatch(/the Unarchive button on its page/);
    }
  });

  test("anything can be fixed on a batch that isn't archived, as before", () => {
    expect(archivedFixBlocker("harvested", "Dried")).toBeUndefined();
    expect(archivedFixBlocker("moved", undefined)).toBeUndefined();
    expect(archivedFixBlocker("harvested", "Drying", "weight")).toBeUndefined();
  });

  test("lists its notes, harvests and dry dones, never the archive, edits or other events", () => {
    const choices = (["archived", "note", "edited", "dry_done", "harvested", "moved"] as EventType[]).map(
      (type, i) => ({ id: String(i), type }),
    );
    expect(archivedFixChoices(choices).map((c) => c.id)).toEqual(["1", "3", "4"]);
  });
});

describe("textFixBlocker (T163)", () => {
  test("any event's notes, but not a split's or an archive's", () => {
    for (const type of ["note", "sown", "cloned", "moved", "loss", "flipped", "harvested"] as const) {
      expect(textFixBlocker(type)).toBeUndefined();
    }
    expect(textFixBlocker("split")).toMatch(/split or an archive/);
    expect(textFixBlocker("archived")).toMatch(/split or an archive/);
  });

  test("an archived batch takes a notes fix on any event", () => {
    expect(archivedFixBlocker("harvested", "Archived", "text")).toBeUndefined();
    // The page doesn't offer a flip's notes there, but the server takes them: harmless.
    expect(archivedFixBlocker("flipped", "Archived", "text")).toBeUndefined();
    expect(archivedFixBlocker("harvested", "Archived")).toMatch(/only its weight/);
  });
});

import { describe, expect, test } from "vitest";
import type { EventType } from "@/db/event-types";
import { batchStatus, dateFixBlocker, voidBlocker } from "./batch-status";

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

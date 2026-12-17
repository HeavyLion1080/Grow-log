import { describe, expect, test } from "vitest";
import type { EventType } from "@/db/event-types";
import { activeEvents } from "./batch-status";
import { changeFlowerEvents, flowerWarning } from "./flower-event";
import { orderWarning, stepsFor } from "./stage-order";

const event = (id: string, type: EventType, voidsEventId: string | null = null) => ({
  id,
  type,
  voidsEventId,
  isEstimated: id === "guess",
  notes: `Notes ${id}`,
});

describe("changeFlowerEvents", () => {
  const history = [
    event("sown", "sown"),
    event("wrong", "flipped"),
    event("guess", "flipped"),
    event("harvest", "harvested"),
    event("void", "voided", "wrong"),
  ];

  test("only a flip that still counts changes, and keeps its notes and estimated tag", () => {
    const changed = changeFlowerEvents(activeEvents(history), true);
    expect(changed).toEqual([
      {
        ...event("guess", "flowering"),
        reason: "The strain was changed to an autoflower.",
        keepsCreatedAt: true,
      },
    ]);
  });

  test("works the other way round, and leaves the right kind alone", () => {
    expect(changeFlowerEvents([event("a", "flowering")], false).map((e) => e.type)).toEqual([
      "flipped",
    ]);
    expect(changeFlowerEvents([event("a", "flowering")], true)).toEqual([]);
  });

  test("harvesting afterwards gives no warning, but would if the flip had stayed", () => {
    const warning = (types: EventType[]) =>
      orderWarning("harvested", stepsFor(true), types, types);
    expect(warning(["sown", "to_veg", "flowering"])).toBeUndefined();
    expect(warning(["sown", "to_veg", "flipped"])).toContain("hadn't started flowering");
  });
});

test("the warning only mentions archived and split batches if there are any", () => {
  const plain = flowerWarning(true, { count: 1, archived: 0, split: 0 });
  expect(plain).toContain("1 batch has a flip logged.");
  expect(plain).not.toContain("archived");
  expect(plain).not.toContain("split");
  const all = flowerWarning(false, { count: 3, archived: 1, split: 2 });
  expect(all).toContain('3 batches have "Started flowering" logged.');
  expect(all).toContain("1 is archived, so unarchive it first");
  expect(all).toContain("2 were split, so the batches made from them change too.");
});

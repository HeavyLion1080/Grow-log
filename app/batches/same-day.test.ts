import { describe, expect, test } from "vitest";
import { groupedWarning, isSharedStep, sameDayEvents, type StageEventOption } from "./same-day";

const timeZone = "America/New_York";

let next = 0;
function flip(batchId: string, at: string, more: Partial<StageEventOption> = {}): StageEventOption {
  return {
    eventId: `e${++next}`,
    batchId,
    type: "flipped",
    occurredAt: new Date(at),
    isEstimated: true,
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

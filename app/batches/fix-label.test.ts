import { describe, expect, it } from "vitest";
import { fixLabel } from "./fix-label";
import type { FixKind, Replacement, TimelineItem } from "./timeline";

const day = (d: number, hour = 12) => new Date(2026, 11, d, hour);
const label = (fix: FixKind, to: Partial<Replacement> | null, from: Partial<TimelineItem> = {}) => {
  const base = { type: "flipped", occurredAt: day(1), isEstimated: false, weightGrams: null, weighedAs: null } as const;
  return fixLabel({
    ...base,
    id: "e",
    lossCount: null,
    notes: null,
    ...from,
    voided: {
      fix,
      reason: null,
      isAppChange: false,
      at: day(2),
      replacement: to ? { ...base, ...to } : undefined,
      ...from.voided,
    },
  });
};

describe("fixLabel", () => {
  it("says the tags a note has now (T61)", () => {
    expect(label("tags", { tags: ["Feeding", "Pest"] })?.text).toBe("Tags changed to Feeding, Pest");
    expect(label("tags", { tags: [] })?.text).toBe("Tags taken off");
  });

  it("says the new date, and if it's a guess", () => {
    expect(label("date", { occurredAt: day(3) })).toEqual({ text: "Date changed to Dec 3, 2026", isEstimated: false });
    expect(label("date", { occurredAt: day(3), isEstimated: true })?.isEstimated).toBe(true);
  });

  it("doesn't say the date changed when it's the same day", () => {
    expect(label("date", { occurredAt: day(1, 15) }, { isEstimated: true })?.text).toBe("Date confirmed");
    expect(label("date", { isEstimated: true })?.text).toBe("Date changed to a guess");
    expect(label("date", { occurredAt: day(1, 15) })?.text).toBe("Logged again on the same day");
  });

  it("says the new zone, event and weight", () => {
    expect(label("zone", { type: "moved", zoneName: "Veg · Bench 1 · A2" })?.text).toBe("Zone changed to Veg · Bench 1 · A2");
    expect(label("zone", { type: "moved" })?.text).toBe("Zone changed");
    expect(label("type", { type: "flowering" })?.text).toBe("Changed to Started flowering");
    expect(label("weight", { weightGrams: 452.5, weighedAs: "fan_leaves_off" })?.text).toBe(
      "Weight changed to 452.5 g (16 oz), fan leaves off",
    );
    expect(label("weight", { weightGrams: 90 })?.text).toBe("Weight changed to 90 g (3.17 oz)");
    expect(label("weight", {})?.text).toBe("Weight removed");
  });

  it("keeps calling one that never happened a mistake, and leaves the rest alone", () => {
    expect(label("mistake", null)?.text).toBe("Marked as a mistake");
    expect(fixLabel({ occurredAt: day(1), isEstimated: false } as TimelineItem)).toBeUndefined();
  });
});

describe("a note's text (T58)", () => {
  it("says the text changed", () => {
    expect(label("text", { type: "note" }, { type: "note" })?.text).toBe("Text changed");
  });

  it("says the notes changed on any other event (T163)", () => {
    expect(label("text", { type: "flipped" })?.text).toBe("Notes changed");
  });
});

describe("notes added to (T172)", () => {
  it("says the notes or text were added to", () => {
    const added = { voided: { isAddedTo: true } } as unknown as Partial<TimelineItem>;
    expect(label("text", {}, added)?.text).toBe("Notes added to");
    expect(label("text", { type: "note" }, { type: "note", ...added })?.text).toBe("Text added to");
  });
});

import type { EventType } from "@/db/event-types";
import { describe, expect, test } from "vitest";
import { cutsOf, duplicateCut, duplicateQuestion, sameDayCuts } from "./same-day-cuts";

const NY = "America/New_York";
const cloned = (at: Date, more = {}) => ({
  type: "cloned" as EventType,
  occurredAt: at,
  isEstimated: false,
  notes: null as string | null,
  ...more,
});
const batch = (label: string, at: Date, more = {}) => ({
  phenoId: "p1",
  label,
  plantCount: 12,
  stage: "Clone" as const,
  isSplitUndone: false,
  splitInto: undefined as unknown,
  zoneId: "a1" as string | undefined,
  history: [cloned(at)],
  ...more,
});
const names = (id: string) => ({ a1: "Veg · Bench 1 · A1", b3: "Flower 2 · Table 1 · B3" })[id];
// 7 PM and 8 PM in New York on Dec 22: the second is already Dec 23 in UTC.
const sevenPm = new Date("2026-12-23T00:00:00Z");
const eightPm = new Date("2026-12-23T01:00:00Z");

describe("same-day cuts (T181)", () => {
  test("finds the pheno's batches cut that day on the device's calendar", () => {
    const cuts = cutsOf(
      [
        batch("Tray 1", sevenPm),
        batch("Tray 2", eightPm, { zoneId: "b3" }),
        batch("Other pheno", sevenPm, { phenoId: "p2" }),
        batch("Day before", new Date("2026-12-21T17:00:00Z")),
      ],
      names,
    );
    expect(sameDayCuts(cuts, "p1", "2026-12-22", NY).map((c) => c.label)).toEqual([
      "Tray 1",
      "Tray 2",
    ]);
    expect(sameDayCuts(cuts, "p1", "2026-12-23", NY)).toEqual([]);
  });

  test("leaves out an unknown cut date, archived and split batches, and seeds", () => {
    const unknown = batch("Unknown", sevenPm, {
      history: [cloned(sevenPm, { isEstimated: true, notes: "Start date unknown." })],
    });
    const cuts = cutsOf(
      [
        unknown,
        batch("Archived", sevenPm, { stage: "Archived" }),
        batch("Split original", sevenPm, { splitInto: [{}] }),
        batch("Undone split", sevenPm, { isSplitUndone: true }),
        batch("From seed", sevenPm, { history: [{ ...cloned(sevenPm), type: "sown" as EventType }] }),
      ],
      names,
    );
    expect(cuts.map((c) => c.label)).toEqual([]);
  });

  test("a batch made by a split counts at its own zone, with the cut carried over", () => {
    const cuts = cutsOf([batch("Split part", sevenPm, { zoneId: "b3" })], names);
    expect(duplicateCut(cuts, "p1", "2026-12-22", NY, "b3")?.label).toBe("Split part");
    expect(duplicateCut(cuts, "p1", "2026-12-22", NY, "a1")).toBeUndefined();
  });

  test("asks about the one in the same zone, naming it", () => {
    const cuts = cutsOf([batch("Tray 1", sevenPm)], names);
    const cut = duplicateCut(cuts, "p1", "2026-12-22", NY, "a1")!;
    expect(duplicateQuestion("Lemon Cherry Gelato #1", "Dec 22", cut)).toBe(
      "You already have Lemon Cherry Gelato #1 cut Dec 22 in Veg · Bench 1 · A1: Tray 1. This looks like a duplicate. Add it anyway?",
    );
  });
});

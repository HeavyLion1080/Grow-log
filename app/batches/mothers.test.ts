import { describe, expect, it } from "vitest";
import type { EventType } from "@/db/event-types";
import { motherDaysAtCut, mothersOf, motherTime, onlyMother, type MotherOption } from "./mothers";

const clock = { today: "2026-12-27", timeZone: "America/New_York" };
const on = (type: EventType, day: string, isEstimated = false) => ({ type, occurredAt: new Date(`${day}T17:00:00Z`), isEstimated });

describe("motherTime", () => {
  it("counts from the day it became one", () => {
    expect(motherTime([on("cloned", "2026-09-01"), on("mother_start", "2026-12-01", true)], clock)).toMatchObject({ days: 26, isEstimated: true, until: undefined });
    expect(motherTime([on("cloned", "2026-09-01")], clock)).toBeUndefined();
  });
  it("counts from the latest start", () => {
    expect(motherTime([on("mother_start", "2026-06-01"), on("mother_start", "2026-12-20")], clock)?.days).toBe(7);
  });
  it.each(["harvested", "archived", "split"] as const)("stops once it's %s", (type) => {
    expect(motherTime([on("mother_start", "2026-12-01"), on(type, "2026-12-11")], clock)?.days).toBe(10);
  });
  it("goes on after a reveg", () => {
    expect(motherTime([on("mother_start", "2026-12-01"), on("harvested", "2026-12-11"), on("to_veg", "2026-12-12")], clock)?.days).toBe(26);
  });
});

it("says how long it had been a mother when clones were cut", () => {
  const history = [on("mother_start", "2026-06-01"), on("mother_start", "2026-12-01")];
  expect(motherDaysAtCut(history, new Date("2026-12-11T17:00:00Z"), clock.timeZone)?.days).toBe(10);
  expect(motherDaysAtCut(history, new Date("2026-06-11T17:00:00Z"), clock.timeZone)?.days).toBe(10);
  expect(motherDaysAtCut(history, new Date("2026-05-11T17:00:00Z"), clock.timeZone)).toBeUndefined();
});

describe("mothersOf", () => {
  const m = (id: string, more: Partial<MotherOption> = {}): MotherOption => ({ id, phenoId: "p", label: id, isMother: false, isGone: false, ...more });
  const all = [m("Plant 10"), m("Plant 2"), m("Old mom", { isMother: true, isGone: true }), m("Mom", { isMother: true }), m("Other", { phenoId: "q", isMother: true })];
  it("lists mothers first and gone ones last", () => {
    expect(mothersOf(all, "p").map((o) => o.id)).toEqual(["Mom", "Plant 2", "Plant 10", "Old mom"]);
  });
  it("only picks a mother by itself if it's the only one growing", () => {
    expect(onlyMother(all, "p")).toBe("Mom");
    expect(onlyMother([...all, m("Mom 2", { isMother: true })], "p")).toBe("");
    expect(onlyMother(all, "none")).toBe("");
  });
});

import { expect, it } from "vitest";
import { flowerWeek, photosByWeek, weekDue } from "./weekly";

const TZ = "America/New_York";
const at = (day: string) => new Date(`${day}T16:00:00Z`);
const event = (type: "cloned" | "to_veg" | "flipped" | "harvested", day: string) => ({ type, occurredAt: at(day), notes: null });
const events = [event("cloned", "2026-09-01"), event("to_veg", "2026-09-15"), event("flipped", "2026-10-01"), event("harvested", "2026-12-01")];
const photo = (id: string, day: string, more = {}) => ({ id, takenAt: at(day), caption: null, width: 1, height: 1, ...more });

it("counts weeks from the flip, with everything before it as 0", () => {
  expect(["2026-09-30", "2026-10-01", "2026-10-07", "2026-10-08", "2026-12-01"].map((d) => flowerWeek(events, d, TZ))).toEqual([0, 1, 1, 2, undefined]);
});

it("asks once a week in flower only", () => {
  expect(weekDue(events, [at("2026-10-07")], "2026-10-08", TZ)).toBe(2);
  expect(weekDue(events, [at("2026-10-08")], "2026-10-14", TZ)).toBeUndefined();
  expect(weekDue(events, [], "2026-09-30", TZ)).toBeUndefined();
  expect(weekDue(events, [], "2026-12-02", TZ)).toBeUndefined();
});

it("lines batches up by week, whole batch before one problem", () => {
  const a = { name: "A", events, photos: [photo("1", "2026-09-20"), photo("2", "2026-10-02"), photo("3", "2026-10-03", { eventId: "x" })] };
  const b = { name: "B", events: [event("to_veg", "2026-09-20"), event("flipped", "2026-10-10")], photos: [photo("4", "2026-10-11")] };
  expect(photosByWeek([a, b], TZ).map((w) => [w.week, w.shots.map((s) => s.batch.name + s.photo.id)])).toEqual([[0, ["A1"]], [1, ["A2", "B4"]]]);
});

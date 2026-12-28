import { describe, expect, it } from "vitest";
import type { Stage } from "../batches/batch-status";
import { dueItems, unknownHarvest, unknownSown, type DueBatch, type DueCheck, type DueEvent, type DueRun, type DueTask } from "./due-tasks";

const timeZone = "America/New_York";
const today = "2026-12-26";
const clock = { today, timeZone };
/** Noon in New York, this many days before today. */
const ago = (days: number) => new Date(Date.parse("2026-12-26T17:00:00Z") - days * 86_400_000);
const dateAgo = (days: number) => ago(days).toISOString().slice(0, 10);

let n = 0;
const event = (type: DueEvent["type"], days: number, more: Partial<DueEvent> = {}): DueEvent => ({
  id: `e${n++}`, type, occurredAt: ago(days), isEstimated: false, notes: null, ...more,
});
const tick = (days: number, taskId = "t") => event("task", days, { scheduleTaskId: taskId });
const batch = (stage: Stage, history: DueEvent[], more: Partial<DueBatch> = {}): DueBatch => ({
  id: `b${n++}`, stage, isMother: false, isAutoflower: false, plantCount: 4, joinedRunAt: ago(100), history, ...more,
});
/** On flower day `day` today. */
const flowering = (day: number, more: Partial<DueBatch> = {}, ...ticks: DueEvent[]) =>
  batch("Flower", [event("cloned", day + 40), event("to_veg", day + 30), event("flipped", day - 1), ...ticks], more);
const task = (more: Partial<DueTask> = {}): DueTask => ({
  id: "t", name: "Defoliate", checkIn: "garden", countsFrom: "flower", day: 21, untilDay: null, everyDays: null, countsSince: ago(100), ...more,
});
const daily = (more: Partial<DueTask> = {}) => task({ name: "Check pH", day: 1, untilDay: 63, everyDays: 1, ...more });
const run = (tasks: DueTask[], batches: DueBatch[], checks: DueCheck[] = [], more: Partial<DueRun<DueBatch>> = {}): DueRun<DueBatch> => ({
  id: "r", name: "Winter 1", scheduleSince: ago(100), tasks, batches, checks, ...more,
});
const check = (day: string, checkedAt = ago(0)): DueCheck => ({ id: `c${day}`, taskId: "t", day, isSkipped: false, checkedAt });
const got = (r: DueRun<DueBatch>, c = clock) => dueItems(r, c).map((i) => `${i.status} ${i.date}${i.daysLate ? ` ${i.daysLate} late` : ""} x${i.batches.length}`);

describe("one-time tasks", () => {
  it("is due on its day, then late, for each batch on its own day", () => {
    expect(got(run([task()], [flowering(21), flowering(21), flowering(23), flowering(17), flowering(5)]))).toEqual([
      `due ${today} x2`, `overdue ${dateAgo(2)} 2 late x1`, "upcoming 2026-12-30 x1",
    ]);
  });
  it("isn't late until its window ends", () => {
    const [item] = dueItems(run([task({ day: 18, untilDay: 24 })], [flowering(20)]), clock);
    expect(item).toMatchObject({ status: "due", untilDate: "2026-12-30", daysLate: 0 });
    expect(got(run([task({ day: 18, untilDay: 24 })], [flowering(25)]))).toEqual([`overdue ${dateAgo(1)} 1 late x1`]);
  });
  it("stays done after its day, its name or the flip's date changes", () => {
    expect(got(run([task()], [flowering(40, {}, tick(20))]))).toEqual([]);
    // The flip was corrected to after the tick.
    expect(got(run([task()], [flowering(21, {}, tick(22))]))).toEqual([]);
    expect(got(run([task({ day: 24 })], [flowering(40, {}, tick(20))]))).toEqual([]);
  });
  it("shows what was done today, to take it back", () => {
    const done = tick(0);
    expect(dueItems(run([task()], [flowering(21, {}, done)]), clock)[0]).toMatchObject({ status: "done", tickIds: [done.id] });
  });
  it("never counts days from before the schedule, the batch or the task was there", () => {
    const b = flowering(40);
    expect(got(run([task()], [b], [], { scheduleSince: ago(3) }))).toEqual([]);
    expect(got(run([task()], [{ ...b, joinedRunAt: ago(3) }]))).toEqual([]);
    expect(got(run([task({ countsSince: ago(3) })], [b]))).toEqual([]);
    expect(got(run([task({ day: 38 })], [b], [], { scheduleSince: ago(3) }))).toEqual([`overdue ${dateAgo(2)} 2 late x1`]);
  });
  it("is asked again in a second flower, after a reveg", () => {
    const history = [event("cloned", 200), event("to_veg", 190), event("flipped", 160), tick(140), event("harvested", 100), event("to_veg", 99), event("flipped", 20)];
    expect(got(run([task()], [batch("Flower", history)]))).toEqual([`due ${today} x1`]);
  });
  it("leaves out dead batches, other stages and mothers in veg", () => {
    const veg = task({ countsFrom: "veg", day: 5 });
    const inVeg = (more = {}) => batch("Veg", [event("cloned", 20), event("to_veg", 4)], more);
    expect(got(run([veg], [inVeg(), inVeg({ isMother: true }), inVeg({ plantCount: 0 }), flowering(5)]))).toEqual([`due ${today} x1`]);
  });
  it("counts an autoflower's age from the day it was sown, also as a seedling", () => {
    const sown = task({ countsFrom: "sown", day: 10 });
    const auto = (stage: Stage, start: DueEvent, ...rest: DueEvent[]) => batch(stage, [start, ...rest], { isAutoflower: true });
    expect(got(run([sown], [auto("Seedling", event("sown", 9)), auto("Veg", event("sown", 9), event("to_veg", 2)), batch("Seedling", [event("sown", 9)])]))).toEqual([`due ${today} x2`]);
  });
});

describe("repeating tasks", () => {
  it("is one job for the whole run, on batches flipped on different days", () => {
    const items = dueItems(run([daily()], [flowering(21), flowering(24)], [check(dateAgo(1))]), clock);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "run", status: "due", days: [21, 24] });
  });
  it("shows only the latest one that was missed, until today's is done", () => {
    expect(got(run([daily()], [flowering(21)]))).toEqual([`due ${today} x1`, `overdue ${dateAgo(1)} 1 late x1`]);
    expect(got(run([daily()], [flowering(21)], [check(today)]))).toEqual([`done ${today} x1`]);
  });
  it("asks every day again after the flip's date is fixed", () => {
    // Checked on days 1 to 10, then the flip turned out to be 3 days later.
    const checks = Array.from({ length: 10 }, (_, i) => check(dateAgo(i + 1), ago(i + 1)));
    expect(got(run([daily()], [flowering(8)], checks))).toEqual([`due ${today} x1`]);
  });
  it("counts every few days from the batch furthest along", () => {
    const every3 = daily({ everyDays: 3 });
    expect(got(run([every3], [flowering(22), flowering(20)], [check(dateAgo(3))]))).toEqual([`due ${today} x2`, "upcoming 2026-12-29 x2"]);
    // Day 23: day 22's turn was missed yesterday.
    expect(got(run([every3], [flowering(23)]))).toEqual([`overdue ${dateAgo(1)} 1 late x1`, "upcoming 2026-12-28 x1"]);
    // Done a day late, for the turn it was due.
    expect(got(run([every3], [flowering(23)], [check(dateAgo(1), ago(1))]))).toEqual(["upcoming 2026-12-28 x1"]);
  });
  it("stops after its last day, and isn't late from before the schedule was added", () => {
    expect(got(run([daily({ untilDay: 20 })], [flowering(30)]))).toEqual([]);
    expect(got(run([daily()], [flowering(30)], [], { scheduleSince: ago(0) }))).toEqual([`due ${today} x1`]);
  });
});

it("follows the device's calendar", () => {
  // Flipped at 11 PM in New York, which is the next day in UTC.
  const b = batch("Flower", [event("cloned", 60), event("flipped", 0, { occurredAt: new Date("2026-12-07T04:00:00Z") })]);
  expect(got(run([task()], [b]))).toEqual([`due ${today} x1`]);
  expect(got(run([task()], [b]), { today, timeZone: "UTC" })).toEqual(["upcoming 2026-12-27 x1"]);
});

it("counts autoflowers whose sown date isn't known, if a task needs it", () => {
  const sown = event("sown", 20, { isEstimated: true, notes: "Start date unknown." });
  const batches = [batch("Veg", [sown, event("to_veg", 4)], { isAutoflower: true }), flowering(3)];
  const byAge = task({ countsFrom: "sown", day: 10 });
  expect(unknownSown({ tasks: [byAge], batches })).toBe(1);
  expect(unknownSown({ tasks: [task()], batches })).toBe(0);
  expect(got(run([byAge], batches))).toEqual([]);
});

it("keeps skipped apart from done", () => {
  const skipped = { ...tick(0), taskSkipped: true };
  const items = dueItems(run([task()], [flowering(21, {}, tick(0)), flowering(21, {}, skipped)]), clock);
  expect(items.map((i) => i.isSkipped).toSorted()).toEqual([false, true]);
});

describe("outside veg and flower (T240)", () => {
  it("counts from the dry done, e.g. burping jars", () => {
    const burp = daily({ countsFrom: "dried", untilDay: 14 });
    const dried = (days: number) => batch("Dried", [event("cloned", 100), event("flipped", 70), event("harvested", 20), event("dry_done", days)]);
    expect(got(run([burp], [dried(0)], [], { scheduleSince: ago(0) }))).toEqual([`due ${today} x1`]);
    expect(got(run([burp], [dried(14)], [check(dateAgo(1))]))).toEqual([]);
    expect(got(run([burp], [flowering(5)]))).toEqual([]);
  });
  const flowerTime = { min: 56, max: 63, isFromSeed: false } as never;
  it("counts back from the expected harvest", () => {
    // Ready on flower day 56: day 49 is 7 days before that.
    const last = task({ name: "Last feed", countsFrom: "harvest", day: 7 });
    expect(got(run([last], [flowering(49, { flowerTime }), flowering(47, { flowerTime }), flowering(50, { flowerTime }), flowering(49)]))).toEqual([
      `due ${today} x1`, "upcoming 2026-12-28 x1", `overdue ${dateAgo(1)} 1 late x1`,
    ]);
    expect(unknownHarvest({ tasks: [last], batches: [flowering(49), flowering(49, { flowerTime })] })).toBe(1);
    // From 14 to 10 days before: due the whole time, late after that.
    const [item] = dueItems(run([task({ countsFrom: "harvest", day: 10, untilDay: 14 })], [flowering(44, { flowerTime })]), clock);
    expect(item).toMatchObject({ status: "due", untilDate: "2026-12-28" });
  });
});

it("doesn't ask a turn again when the batch furthest along is chopped (T259)", () => {
  const every4 = daily({ everyDays: 4 });
  // Checked yesterday on the chopped one's days. By the other one it would be today's turn.
  expect(got(run([every4], [flowering(21)], [check(dateAgo(1), ago(1))]))).toEqual([`done ${today} x1`, "upcoming 2026-12-30 x1"]);
  // Checked 3 of 4 days ago: skipping today would leave it for a week.
  expect(got(run([every4], [flowering(21)], [check(dateAgo(3), ago(3))]))).toEqual([`due ${today} x1`, "upcoming 2026-12-30 x1"]);
});

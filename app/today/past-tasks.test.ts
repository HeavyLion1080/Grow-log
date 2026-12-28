import { describe, expect, it } from "vitest";
import { dueItems } from "./due-tasks";
import { pastRows, type PastBatch, type PastCheck, type PastEvent, type PastRun, type PastTask, type PastWindow, taskWindows } from "./past-tasks";

const timeZone = "America/New_York";
const today = "2026-12-26";
const clock = { today, timeZone };
/** Noon in New York, this many days before today. */
const ago = (days: number) => new Date(Date.parse("2026-12-26T17:00:00Z") - days * 86_400_000);
const dateAgo = (days: number) => ago(days).toISOString().slice(0, 10);

let n = 0;
const event = (type: PastEvent["type"], days: number, more: Partial<PastEvent> = {}): PastEvent => ({
  id: `e${n++}`, type, occurredAt: ago(days), isEstimated: false, notes: null, lossCount: null, ...more,
});
const tick = (days: number, more: Partial<PastEvent> = {}) => event("task", days, { scheduleTaskId: "t", taskName: "Defoliate", ...more });
const batch = (history: PastEvent[], more: Partial<PastBatch> = {}): PastBatch => ({
  id: `b${n++}`, name: "Batch", isMother: false, isAutoflower: false, startingPlantCount: 4, joinedRunAt: ago(300), history, ...more,
});
/** Flipped and harvested this many days ago. */
const grown = (flip: number, harvest: number | undefined, ...more: PastEvent[]) =>
  batch([event("cloned", flip + 40), event("to_veg", flip + 30), event("flipped", flip), ...(harvest === undefined ? [] : [event("harvested", harvest)]), ...more]);
const said = (more: Partial<PastWindow> = {}): PastWindow => ({
  name: "Defoliate", countsFrom: "flower", day: 21, untilDay: null, everyDays: null, from: ago(300), since: ago(300), ...more,
});
const daily = (more: Partial<PastWindow> = {}) => said({ name: "Check pH", day: 1, untilDay: 63, everyDays: 1, ...more });
const task = (...windows: PastWindow[]): PastTask => ({ id: "t", scheduleName: "Flower", isOpen: true, windows });
const run = (tasks: PastTask[], batches: PastBatch[], checks: PastCheck[] = []): PastRun => ({ id: "r", tasks, batches, checks });
const check = (days: number, more: Partial<PastCheck> = {}): PastCheck => ({ id: `c${days}`, taskId: "t", taskName: "Check pH", day: dateAgo(days), isSkipped: false, checkedAt: ago(days), ...more });
const got = (r: PastRun, batchId?: string) =>
  pastRows(r, clock, batchId).flatMap((row) => row.entries.map((e) => `${e.status} ${e.date}${e.days ? ` d${e.days.low}${e.days.high > e.days.low ? `-${e.days.high}` : ""}` : ""}`));

describe("one-time tasks", () => {
  it("is done, skipped or missed on each batch, on its own day", () => {
    const r = run([task(said())], [grown(80, 20, tick(58)), grown(80, 20, tick(60, { taskSkipped: true })), grown(70, 10)]);
    expect(got(r)).toEqual([`missed ${dateAgo(50)} d21`, `done ${dateAgo(58)} d23`, `skipped ${dateAgo(60)} d21`]);
  });
  it("is late, not missed, while Today still lists it, and says nothing before that", () => {
    expect(got(run([task(said())], [grown(25, undefined), grown(20, undefined), grown(5, undefined)]))).toEqual([`late ${dateAgo(5)} d21`]);
    expect(got(run([{ ...task(said()), isOpen: false }], [grown(25, undefined)]))).toEqual([`missed ${dateAgo(5)} d21`]);
  });
  it("is missed when the chop came inside its window, and left out when it came before", () => {
    const window = task(said({ day: 18, untilDay: 24 }));
    // Chopped on what would be flower day 21, so day 20 was the last.
    expect(got(run([window], [grown(40, 20)]))).toEqual([`missed ${dateAgo(21)} d20`]);
    expect(got(run([window], [grown(40, 23)]))).toEqual([]);
  });
  it("never counts what came due before the batch joined, or after the schedule was taken off", () => {
    const b = grown(80, 20);
    expect(got(run([task(said())], [{ ...b, joinedRunAt: ago(59) }]))).toEqual([]);
    expect(got(run([task(said())], [{ ...b, joinedRunAt: ago(60) }]))).toHaveLength(1);
    expect(got(run([task(said({ until: ago(65) }))], [b]))).toEqual([]);
    // Taken off after the day the plants were chopped, which was before the window's end.
    expect(got(run([task(said({ day: 18, untilDay: 24, until: ago(18) }))], [grown(40, 20)]))).toHaveLength(1);
  });
  it("goes by what it says now while the batch is still in flower", () => {
    // Due on day 21, moved to day 30 on day 25.
    const moved = task(said({ until: ago(5) }), said({ day: 30, from: ago(5), since: ago(5) }));
    expect(got(run([moved], [grown(29, undefined)]))).toEqual([]);
    expect(got(run([moved], [grown(31, undefined)]))).toEqual([`late ${dateAgo(2)} d30`]);
    // Moved back to a day that was over already.
    expect(got(run([task(said({ day: 30, until: ago(5) }), said({ from: ago(5), since: ago(5) }))], [grown(28, undefined)]))).toEqual([]);
  });
  it("still knows a miss after its days were changed for the next run", () => {
    // Missed on day 21, then changed to day 22 on day 45.
    const edited = (flip: number) => task(said({ until: ago(flip - 44) }), said({ day: 22, from: ago(flip - 44), since: ago(flip - 44) }));
    expect(got(run([edited(50)], [grown(50, undefined)]))).toEqual([`missed ${dateAgo(30)} d21`]);
    expect(got(run([edited(80)], [grown(80, 20)]))).toEqual([`missed ${dateAgo(60)} d21`]);
    // The schedule was taken off after the miss and put back later.
    const back = task(said({ until: ago(25) }), said({ from: ago(10), since: ago(10) }));
    expect(got(run([back], [grown(50, undefined)]))).toEqual([`missed ${dateAgo(30)} d21`]);
  });
  it("goes by what it said last in a flower that's over, and by the name it had", () => {
    const later = task(said({ name: "Strip", until: ago(15) }), said({ day: 40, from: ago(15), since: ago(15) }));
    const rows = pastRows(run([later], [grown(80, 20)]), clock);
    expect(rows[0]).toMatchObject({ name: "Defoliate", planned: { day: 40 }, entries: [{ status: "missed", name: "Strip", planned: { day: 21 } }] });
  });
  it("counts once for a tick from when it counted from veg", () => {
    const moved = task(said({ countsFrom: "veg", day: 10, until: ago(30) }), said({ from: ago(30), since: ago(30) }));
    expect(got(run([moved], [grown(28, undefined, tick(40))]))).toHaveLength(1);
  });
  it("counts each flower of a reveg on its own", () => {
    const history = [event("cloned", 250), event("to_veg", 240), event("flipped", 200), tick(180), event("harvested", 130), event("to_veg", 129), event("flipped", 100), event("harvested", 30)];
    expect(got(run([task(said())], [batch(history)]))).toEqual([`missed ${dateAgo(80)} d21`, `done ${dateAgo(180)} d21`]);
  });
  it("leaves out mothers in veg and dead plants", () => {
    const veg = task(said({ countsFrom: "veg", day: 5 }));
    const history = () => [event("cloned", 100), event("to_veg", 90)];
    expect(got(run([veg], [batch(history(), { isMother: true }), batch([...history(), event("loss", 88, { lossCount: 4 })])]))).toEqual([]);
    expect(got(run([veg], [batch([...history(), event("loss", 88, { lossCount: 3 })])]))).toHaveLength(1);
  });
  it("counts an autoflower's age through seedling, veg and flower once", () => {
    const sown = task(said({ countsFrom: "sown", day: 30 }));
    const auto = (more: Partial<PastEvent> = {}) => batch([event("sown", 90, more), event("to_veg", 75), event("flowering", 60), event("harvested", 15)], { isAutoflower: true });
    expect(got(run([sown], [auto()]))).toEqual([`missed ${dateAgo(61)} d30`]);
    expect(got(run([sown], [auto({ isEstimated: true, notes: "Start date unknown." })]))).toEqual([]);
  });
  it("still shows a tick whose flip was undone", () => {
    expect(got(run([task(said())], [batch([event("cloned", 100), event("to_veg", 90), tick(20)])]))).toEqual([`done ${dateAgo(20)}`]);
  });
});

describe("repeating tasks", () => {
  it("lists each turn, never today's as missed", () => {
    const r = run([task(daily())], [grown(4, undefined)], [check(4), check(2, { isSkipped: true })]);
    expect(got(r)).toEqual([`missed ${dateAgo(1)} d4`, `skipped ${dateAgo(2)} d3`, `missed ${dateAgo(3)} d2`, `done ${dateAgo(4)} d1`]);
  });
  it("counts the batches that were there on that day", () => {
    const [a, b] = [grown(10, 6), grown(5, undefined)];
    // Nothing was in flower from the first one's chop until the second flip.
    expect(got(run([task(daily())], [a, b])).length).toBe(4 + 5);
    expect(got(run([task(daily())], [a, { ...b, joinedRunAt: ago(3) }])).length).toBe(4 + 3);
    // Only its own days show on a batch.
    expect(got(run([task(daily())], [a, b]), b.id).length).toBe(5);
    expect(got(run([task(daily({ day: 3, untilDay: 4 }))], [a, b]), b.id)).toEqual([`missed ${dateAgo(2)} d4`, `missed ${dateAgo(3)} d3`]);
  });
  it("takes a check a day late for the turn it was due", () => {
    expect(got(run([task(daily({ everyDays: 3 }))], [grown(8, undefined)], [check(7), check(5), check(2)]))).toEqual([
      `done ${dateAgo(2)} d7`, `done ${dateAgo(5)} d4`, `done ${dateAgo(7)} d2`,
    ]);
  });
  it("keeps every check, also two on one turn or one that fits none", () => {
    const checks = [check(20), check(5), check(4)];
    expect(got(run([task(daily({ everyDays: 3 }))], [grown(5, undefined)], checks))).toEqual([
      `missed ${dateAgo(2)} d4`, `done ${dateAgo(4)} d2`, `done ${dateAgo(5)} d1`, `done ${dateAgo(20)}`,
    ]);
  });
  it("goes by the batch furthest along on that day, also after it's gone", () => {
    // Every 3 days, from the first batch's days until it was chopped, then from the second one's.
    const r = run([task(daily({ everyDays: 3 }))], [grown(10, 5), grown(8, undefined)]);
    expect(got(r)).toEqual([2, 5, 7, 10].map((d) => expect.stringContaining(`missed ${dateAgo(d)}`)));
  });
  it("uses what it said on each day, and stops when it was removed", () => {
    const r = run([task(daily({ until: ago(6) }), daily({ name: "Check pH and EC", everyDays: 2, from: ago(6), since: ago(6), until: ago(2) }))], [grown(8, undefined)], [check(7, { checkedAt: ago(3) })]);
    expect(got(r)).toEqual([`missed ${dateAgo(4)} d5`, `missed ${dateAgo(6)} d3`, `done ${dateAgo(7)} d2`, `missed ${dateAgo(8)} d1`]);
    expect(pastRows(r, clock)[0].entries[2]).toMatchObject({ tickedOn: dateAgo(3), name: "Check pH" });
  });
});

it("calls late what Today calls late", () => {
  for (let i = 0; i < 300; i++) {
    const pick = (max: number) => (i * 7919 + n++ * 104_729) % max;
    const flip = pick(60);
    const [day, window, every] = [1 + pick(40), pick(5), 1 + pick(4)];
    const [scheduleSince, joinedRunAt, since] = [ago(pick(80)), ago(pick(80)), ago(pick(80))];
    const b = { ...grown(flip, undefined), joinedRunAt };
    for (const everyDays of [null, every]) {
      const days = { countsFrom: "flower" as const, day, untilDay: day + window || null, everyDays };
      const start = since > scheduleSince ? since : scheduleSince;
      const past = got(run([task(said({ ...days, from: start, since: start }))], [b]));
      const due = dueItems(
        { id: "r", name: "", scheduleSince, checks: [], tasks: [{ ...days, id: "t", name: "", checkIn: "start", countsSince: since }], batches: [{ ...b, stage: "Flower", plantCount: 4 }] },
        clock,
      ).filter((d) => d.status === "overdue");
      // Changed since: Today only goes by what it says now, so nothing else is late here either.
      if (everyDays === null) {
        const old = said({ day: 1 + pick(40), from: ago(90), since: ago(90), until: start });
        const late = got(run([task(old, said({ ...days, from: start, since: start }))], [b])).filter((e) => e.startsWith("late"));
        expect(late.length).toBe(due.length);
      }
      // Today shows only the latest turn that was missed.
      if (due.length > 0) expect(past[0]).toContain(due[0].date);
      else if (everyDays === null) expect(past).toEqual([]);
    }
  }
});

it("shows what a batch was ticked for in a run it was in before", () => {
  const b = grown(80, 20, tick(60, { scheduleTaskId: "other", taskName: "Top" }));
  expect(pastRows(run([], [b]), clock, b.id)).toMatchObject([{ name: "Top", isOpen: false, entries: [{ status: "done" }] }]);
  expect(pastRows(run([], [b]), clock)).toEqual([]);
});

describe("taskWindows", () => {
  const days = { countsFrom: "flower" as const, day: 21, untilDay: null, everyDays: null };
  const now = { ...days, name: "Defoliate", createdAt: ago(100), removedAt: null };
  it("fits what it said into the time its schedule was on the run", () => {
    expect(taskWindows(now, [], [{ since: ago(120), until: ago(80) }, { since: ago(50) }])).toMatchObject([
      { from: ago(100), until: ago(80), since: ago(100) },
      { from: ago(50), until: undefined, since: ago(50) },
    ]);
    expect(taskWindows({ ...now, removedAt: ago(60) }, [], [{ since: ago(50) }])).toEqual([]);
  });
  it("keeps its days' age through a new name, not through new days", () => {
    const versions = [{ ...days, name: "Strip", usedUntil: ago(70) }, { ...days, name: "Defoliate", day: 20, usedUntil: ago(40) }];
    expect(taskWindows(now, versions, [{ since: ago(200) }]).map((w) => [w.name, w.day, w.since])).toEqual([
      ["Strip", 21, ago(100)], ["Defoliate", 20, ago(70)], ["Defoliate", 21, ago(40)],
    ]);
    expect(taskWindows(now, versions.slice(0, 1), [{ since: ago(200) }]).map((w) => w.since)).toEqual([ago(100), ago(100)]);
  });
});

it("keeps a batch that left the run until that day (T258)", () => {
  // Flower day 21 was 59 days ago.
  const b = grown(80, 20);
  expect(got(run([task(said())], [{ ...b, leftRunAt: ago(60) }]))).toEqual([]);
  expect(got(run([task(said())], [{ ...b, leftRunAt: ago(50) }]))).toEqual([`missed ${dateAgo(60)} d21`]);
  // Ticked in the next run, with the same schedule.
  expect(got(run([task(said())], [{ ...grown(80, 20, tick(40)), leftRunAt: ago(50) }]))).toEqual([`missed ${dateAgo(60)} d21`]);
  expect(got(run([task(daily())], [{ ...grown(5, undefined), leftRunAt: ago(3) }]))).toEqual([`missed ${dateAgo(4)} d2`, `missed ${dateAgo(5)} d1`]);
});

it("counts back from the harvest for a batch that was chopped (T240)", () => {
  const flowerTime = { min: 56, max: 63, isFromSeed: false } as never;
  const feed = task(said({ name: "Last feed", countsFrom: "harvest", day: 7 }));
  // Day 49 of a flower that started 60 days ago.
  const [entry] = pastRows(run([feed], [{ ...grown(60, 5), flowerTime }]), clock)[0].entries;
  expect(entry).toMatchObject({ status: "missed", date: dateAgo(12), planned: { day: 7, untilDay: null } });
  expect(got(run([feed], [grown(60, 5)]))).toEqual([]);
});

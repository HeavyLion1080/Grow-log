import { describe, expect, it } from "vitest";
import { countedDays, daysChanged, HARVEST_DAY, mirrored, readTask, taskWhen, type TaskFields } from "./task-checks";

const read = (fields: Record<string, string>) =>
  readTask((n) => ({ name: "Defoliate", countsFrom: "flower", checkIn: "garden", repeats: "once", day: "21", ...fields })[n] ?? "");

describe("readTask", () => {
  it("reads a day, a window and a repeat", () => {
    expect(read({}).task).toMatchObject({ day: 21, untilDay: null, everyDays: null });
    expect(read({ untilDay: "24" }).task).toMatchObject({ day: 21, untilDay: 24, everyDays: null });
    expect(read({ repeats: "repeat", everyDays: "3", untilDay: "42" }).task).toMatchObject({ everyDays: 3, untilDay: 42 });
    // Left over from before "Repeats" was unticked.
    expect(read({ everyDays: "3" }).task).toMatchObject({ everyDays: null });
  });
  it("refuses what the database would", () => {
    const bads: Record<string, string>[] = [{ name: " " }, { day: "0" }, { day: "301" }, { day: "2.5" }, { untilDay: "20" }, { countsFrom: "x" }, { checkIn: "" }, { repeats: "repeat", everyDays: "1" }, { repeats: "repeat", everyDays: "0", untilDay: "30" }];
    for (const bad of bads) {
      expect(read(bad).error, JSON.stringify(bad)).toBeDefined();
    }
  });
});

it("says when a task is due", () => {
  const days = { countsFrom: "flower", day: 21, untilDay: null, everyDays: null } as const;
  expect(taskWhen(days)).toBe("Flower day 21 (week 3)");
  expect(taskWhen({ ...days, untilDay: 24 })).toBe("Flower day 21 to 24 (weeks 3 to 4)");
  expect(taskWhen({ ...days, day: 1, untilDay: 63, everyDays: 1 })).toBe("Every day, flower day 1 to 63 (weeks 1 to 9)");
  expect(taskWhen({ ...days, countsFrom: "sown", day: 25 })).toBe("Day 25 since sown (week 4)");
});

it("only counts a change of days as other days", () => {
  const task: TaskFields = { name: "A", countsFrom: "flower", day: 21, untilDay: null, everyDays: null, checkIn: "garden", training: null, onBatches: false };
  expect(daysChanged(task, { ...task })).toBe(false);
  expect(daysChanged(task, { ...task, day: 22 })).toBe(true);
});

it("counts back from the harvest (T240)", () => {
  const back = read({ countsFrom: "harvest", day: "14", untilDay: "10" }).task!;
  expect(back).toMatchObject({ day: 10, untilDay: 14 });
  expect(taskWhen(back)).toBe("14 to 10 days before harvest");
  expect(taskWhen({ ...back, day: 1, untilDay: null })).toBe("1 day before harvest");
  expect(mirrored(back)).toMatchObject({ day: HARVEST_DAY - 14, untilDay: HARVEST_DAY - 10 });
  expect(mirrored(mirrored(back))).toEqual(back);
  expect([countedDays("harvest", HARVEST_DAY - 7), countedDays("harvest", HARVEST_DAY), countedDays("harvest", HARVEST_DAY + 2)]).toEqual(["7 days before harvest", "Expected harvest day", "Past the expected harvest"]);
});

it("doesn't note a daily task on each batch (T243)", () => {
  const spray = { repeats: "repeat", untilDay: "63", day: "1", onBatches: "on" };
  expect(read({ ...spray, everyDays: "7" }).task?.onBatches).toBe(true);
  expect(read({ ...spray, everyDays: "1" }).error).toMatch(/daily/);
  expect(read({ day: "1", onBatches: "on" }).task?.onBatches).toBe(false);
});

import { describe, expect, it } from "vitest";
import { daysChanged, readTask, taskWhen, type TaskFields } from "./task-checks";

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
  const task: TaskFields = { name: "A", countsFrom: "flower", day: 21, untilDay: null, everyDays: null, checkIn: "garden", training: null };
  expect(daysChanged(task, { ...task })).toBe(false);
  expect(daysChanged(task, { ...task, day: 22 })).toBe(true);
});

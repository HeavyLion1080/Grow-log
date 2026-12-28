import { describe, expect, it } from "vitest";
import { choreDue, dueChores, readChore, type Chore } from "./chores";

const chore = (id: string, firstDay: string, last?: string, isSkipped = false): Chore => ({
  id, roomId: "r", roomName: "Veg", name: id, everyDays: 14, firstDay, last: last ? { id: `${id}-check`, day: last, isSkipped } : undefined,
});

describe("a room's chores (T239)", () => {
  it("comes back so many days after it was really done", () => {
    expect(choreDue(chore("pen", "2026-12-01"))).toBe("2026-12-01");
    expect(choreDue(chore("pen", "2026-12-01", "2026-12-20"))).toBe("2027-01-03");
  });
  it("lists what's due, the latest first, and what was ticked today", () => {
    const { due, done } = dueChores(
      [chore("today", "2026-12-28"), chore("late", "2026-12-01", "2026-12-10"), chore("later", "2026-12-29"), chore("done", "2026-12-01", "2026-12-28")],
      "2026-12-28",
    );
    expect(due.map((c) => [c.chore.id, c.day])).toEqual([["late", "2026-12-24"], ["today", "2026-12-28"]]);
    expect(done.map((c) => c.id)).toEqual(["done"]);
  });
  it("needs a name and whole days", () => {
    const read = (name: string, everyDays: string) => readChore((k) => ({ name, everyDays })[k] ?? "");
    expect(read(" Clean filter ", "30").values).toEqual({ name: "Clean filter", everyDays: 30 });
    for (const days of ["", "0", "366", "1.5"]) expect(read("Clean", days).error).toContain("whole number");
    expect(read(" ", "3").error).toBeTruthy();
  });
});

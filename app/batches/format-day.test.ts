import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, test } from "vitest";
import { formatCalendarDay, formatDay, formatDayTime, formatTime, shortDay } from "./format-day";

describe("dates are written one way (T211)", () => {
  // Built from the device's own parts, so these pass in any time zone.
  const at = new Date(2026, 11, 3, 18, 5);

  test("a moment, with and without its time", () => {
    expect(formatDay(at)).toBe("Dec 3, 2026");
    expect(formatTime(at).replace(/\s/, " ")).toBe("6:05 PM");
    expect(formatDayTime(at).replace(/\s(?=PM)/, " ")).toBe("Dec 3, 2026, 6:05 PM");
    expect(shortDay(at)).toBe("Dec 3");
  });

  test("a calendar day stays that day in every time zone", () => {
    expect(formatCalendarDay("2026-12-31")).toBe("Dec 31, 2026");
    expect(formatCalendarDay("2027-01-01")).toBe("Jan 1, 2027");
  });

  test("no other file formats a date itself", () => {
    const appDir = join(__dirname, "..");
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return files(path);
        return /\.tsx?$/.test(name) && !name.includes(".test.") ? [path] : [];
      });
    const own = files(appDir).filter((path) => {
      const text = readFileSync(path, "utf8");
      // dayIn in event-time.ts works out which day it is, not how it's written.
      const isDayIn = path.endsWith("event-time.ts");
      return (
        /toLocale(Date|Time)String/.test(text) || (!isDayIn && /DateTimeFormat\([^)]/.test(text))
      );
    });
    expect(own.map((p) => relative(appDir, p).replaceAll("\\", "/"))).toEqual([
      "batches/format-day.ts",
    ]);
  });
});

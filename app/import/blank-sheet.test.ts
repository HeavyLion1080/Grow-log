import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BLANK_COLUMNS, blankSheet } from "./blank-sheet";
import { planImport } from "./import-plan";
import { readXlsx } from "./xlsx";

const clock = { today: "2026-12-17", timeZone: "America/New_York" };
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-17T17:00:00Z"));
});
afterEach(() => vi.useRealTimers());

it("reads its own blank sheet back, with only the batches missing", () => {
  const { problems, skipped } = planImport(readXlsx(blankSheet()), clock);
  expect(problems).toEqual(["The Batches tab has no batches."]);
  expect(skipped).toHaveLength(3);
});

it("has example rows that would import if they weren't examples", () => {
  const wb = readXlsx(blankSheet());
  for (const rows of wb.sheets.values()) {
    for (const cells of rows) {
      cells.forEach((c, i) => (cells[i] = typeof c === "string" ? c.replace("EXAMPLE ", "") : c));
    }
  }
  const { plan, problems, skipped } = planImport(wb, clock);
  expect(problems).toEqual([]);
  expect(skipped).toEqual([]);
  expect(plan!.batches[0].events.map((e) => [e.type, e.isEstimated])).toEqual([
    ["sown", false],
    ["to_veg", true],
    ["flipped", false],
    ["moved", true],
  ]);
  expect(plan!.strains[0].phenoRows.filter((p) => p.isKeeper).map((p) => p.number)).toEqual([3]);
});

it("only has columns the import reads, so nothing a grower fills in is dropped", () => {
  for (const [tab, columns] of Object.entries(BLANK_COLUMNS)) {
    if (tab === "How to") continue;
    for (const column of columns) {
      const read = new Set<string>();
      const wb = readXlsx(blankSheet());
      const rows = wb.sheets.get(tab)!;
      const at = (rows[0] as string[]).indexOf(column);
      // Something no column takes: every column the import reads says so or changes the plan.
      for (const r of wb.sheets.values()) {
        r.forEach((cells) => cells.forEach((c, i) => (cells[i] = typeof c === "string" ? c.replace("EXAMPLE ", "") : c)));
      }
      const before = JSON.stringify(planImport(wb, clock));
      rows[1][at] = "0 nonsense";
      if (JSON.stringify(planImport(wb, clock)) !== before) read.add(column);
      expect([...read], `${tab}: ${column}`).toEqual([column]);
    }
  }
});

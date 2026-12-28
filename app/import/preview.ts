import { formatCalendarDay } from "../batches/format-day";
import { dayIn } from "../batches/event-time";
import { dayNumber, isUnknownStart, isStageStartEstimated, stageDayLabel, stagePeriods, stageStartedAt } from "../batches/day-counter";
import { CURRENT_STAGES } from "../batches/existing-steps";
import { numberList } from "../strains/pheno-range";
import { timeOf, timeText } from "../strains/flower-time";
import type { RoomMatch } from "./existing-rooms";
import { type Clock, type ImportPlan, nameKey, type PlannedBatch } from "./import-plan";

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** What the Import page shows before anything is saved. Plain text, worked out on the server. */
export type ImportPreview = {
  counts: ImportPlan["counts"];
  rooms: { name: string; type: string; tables: string[] }[];
  strains: { name: string; phenos: string }[];
  stages: { stage: string; batches: number; plants: number; rows: string[] }[];
  warnings: string[];
  skipped: string[];
};

const START = { sown: "sown", cloned: "cloned", rooted: "rooted", to_veg: "to veg", flipped: "flipped", flowering: "first pistils", harvested: "harvested", mother_start: "a mother since" };

/** Each date that's saved, so a wrong one shows before the import, e.g. "sown Oct 1, 2026". */
export function datesText(events: PlannedBatch["events"], clock: Clock): string {
  return events
    .flatMap((e) => {
      const name = START[e.type as keyof typeof START];
      if (!name) return [];
      if (isUnknownStart(e)) return `${name} on an unknown date`;
      const day = formatCalendarDay(dayIn(clock.timeZone, e.occurredAt));
      return `${name} ${day}${e.isEstimated ? " (guess)" : ""}`;
    })
    .join(", ");
}

/** The stage and day the app will show, e.g. "Veg day 20 (week 3), estimated". */
export function stageNow(events: PlannedBatch["events"], clock: Clock): string {
  const stage = stagePeriods(events).at(-1)?.stage;
  const startedAt = stageStartedAt(events);
  if (!stage) return "no stage";
  if (!startedAt) return `${stage} (start date unknown)`;
  const label = stageDayLabel(stage, dayNumber(startedAt, clock));
  return isStageStartEstimated(events) ? `${label}, estimated` : label;
}

export function importPreview(
  plan: ImportPlan,
  matches: RoomMatch[],
  { warnings, skipped }: { warnings: string[]; skipped: string[] },
  clock: Clock,
): ImportPreview {
  return {
    counts: plan.counts,
    rooms: matches.map(({ planned, existing, tables }) => ({
      name: planned.name,
      type: `${planned.type}${existing ? ", already in the app" : ""}`,
      tables: tables.map(
        (t) =>
          `${t.planned.name}, ${t.planned.grid.rows} by ${t.planned.grid.columns}${t.existing ? " (already in the app)" : ""}`,
      ),
    })),
    strains: plan.strains.map((s) => {
      const keepers = s.phenoRows.filter((p) => p.isKeeper).map((p) => p.number);
      const phenos = s.phenoRows.length > 0 ? numberList(s.phenoRows.map((p) => p.number)) : "no phenos";
      const list = (name: string, some: typeof s.phenoRows) => (some.length > 0 ? [`${name}: ${numberList(some.map((p) => p.number))}`] : []);
      const time = timeOf(s, s.isAutoflower);
      return {
        name: s.isAutoflower ? `${s.name} (autoflower)` : s.name,
        phenos: [
          phenos,
          ...(keepers.length > 0 ? [`Keepers: ${numberList(keepers)}`] : []),
          ...list("Outside cuts", s.phenoRows.filter((p) => p.isCut)),
          ...list("Males", s.phenoRows.filter((p) => p.sex === "male")),
          ...list("Females", s.phenoRows.filter((p) => p.sex === "female")),
          ...(s.nicknames.length > 0 ? [`Also called ${s.nicknames.join(", ")}`] : []),
          ...(time ? [`Ready on ${timeText(time)}`] : []),
        ].join(". "),
      };
    }),
    stages: CURRENT_STAGES.map((stage) => plan.batches.filter((b) => b.stage === stage))
      .filter((list) => list.length > 0)
      .map((list) => ({
        stage: list[0].stage,
        batches: list.length,
        plants: list.reduce((n, b) => n + b.plantCount, 0),
        rows: list.map((b) => {
          // "Gelato #1" once, not "Gelato #1 Gelato #1" when the tag says the same.
          const name = `${b.strain} #${b.phenoNumber}`;
          const label = nameKey(b.label) === nameKey(name) ? "" : `, ${b.label}`;
          const plants = `${b.plantCount} ${b.plantCount === 1 ? "plant" : "plants"}`;
          return `${name}${label}: ${stageNow(b.events, clock)}, ${plants}${b.isMother ? ", mother" : ""}${b.motherRow === undefined ? "" : `, cut from ${plan.batches.find((m) => m.row === b.motherRow)?.label}`}, ${b.room} · ${b.table} · ${b.zone}. ${capital(datesText(b.events, clock))}.`;
        }),
      })),
    warnings,
    skipped,
  };
}

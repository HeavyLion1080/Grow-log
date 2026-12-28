import type { EventType } from "@/db/event-types";
import { isCurrent, type ListedBatch } from "./batch-status";
import { daysBetween, type Clock } from "./day-counter";
import { dayIn } from "./event-time";

// How long a batch has been a mother, and which clones were cut from it (T63). Whether it is one is
// only its mother tag: a "mother_start" event just says since when. Shared by the pages (browser) and
// the server. No server-only imports.

type MotherEvent = { type: EventType; occurredAt: Date; isEstimated: boolean };

const GROWING: EventType[] = ["sown", "cloned", "to_veg", "flipped", "flowering"];
const DONE: EventType[] = ["harvested", "frozen", "dry_done", "archived", "split"];

/**
 * Since when it's a mother and for how many days, from its history, oldest first. A length of time, so
 * the first day isn't counted, like days to root. The latest start counts, so one that's tagged again
 * later gets a new one. The days stop once it's harvested, archived or split. Undefined if the day it
 * became one was never logged.
 */
export function motherTime(history: MotherEvent[], { today, timeZone }: Clock) {
  const at = history.findLastIndex((e) => e.type === "mother_start");
  if (at < 0) return undefined;
  const start = history[at];
  // One harvested and grown on again (a reveg) is still going.
  const grownOn = history.findLastIndex((e) => GROWING.includes(e.type));
  const end = history.slice(Math.max(at, grownOn) + 1).find((e) => DONE.includes(e.type));
  const until = end ? dayIn(timeZone, end.occurredAt) : today;
  return {
    since: start.occurredAt,
    until: end?.occurredAt,
    isEstimated: start.isEstimated,
    days: Math.max(0, daysBetween(dayIn(timeZone, start.occurredAt), until)),
  };
}

/**
 * How many days it had been a mother when clones were cut, or undefined if it wasn't one yet. Only ask
 * for a batch tagged as a mother: one split off without the tag still has the day in its history.
 */
export function motherDaysAtCut(history: MotherEvent[], cutAt: Date, timeZone: string) {
  const cutDay = dayIn(timeZone, cutAt);
  const start = history.findLast((e) => e.type === "mother_start" && dayIn(timeZone, e.occurredAt) <= cutDay);
  return start && { days: daysBetween(dayIn(timeZone, start.occurredAt), cutDay), isEstimated: start.isEstimated };
}

/** A batch that clones can have been cut from, for the "Cut from" box. */
export type MotherOption = {
  id: string;
  phenoId: string;
  label: string;
  /** Tagged as a mother, and still growing. */
  isMother: boolean;
  /** Archived or split. Its clones can still be growing. */
  isGone: boolean;
};

/** Every batch as a choice for "Cut from", without ones from an undone split. */
export const motherOptions = (
  batches: (ListedBatch & { id: string; phenoId: string; label: string; isMother: boolean })[],
): MotherOption[] =>
  batches
    .filter((b) => !b.isSplitUndone)
    .map((b) => ({ id: b.id, phenoId: b.phenoId, label: b.label, isMother: b.isMother, isGone: !isCurrent(b) }));

/**
 * The batches of a pheno to pick from: mothers first, then the others, since cuts are taken from plants
 * nobody tagged too, and archived or split ones last. Sorted by label within each.
 */
export function mothersOf(all: MotherOption[], phenoId: string): MotherOption[] {
  const rank = (m: MotherOption) => (m.isGone ? 2 : m.isMother ? 0 : 1);
  return all
    .filter((m) => m.phenoId === phenoId)
    .toSorted((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label, "en", { numeric: true }));
}

/** The one mother of a pheno that's growing, so a new cut starts with it picked. None if there are more. */
export function onlyMother(all: MotherOption[], phenoId: string): string {
  const mothers = all.filter((m) => m.phenoId === phenoId && m.isMother && !m.isGone);
  return mothers.length === 1 ? mothers[0].id : "";
}

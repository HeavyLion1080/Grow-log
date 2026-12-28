import { isPutAway } from "../batches/batch-status";
import type { SharedStep } from "../batches/same-day";
import type { Stage } from "../batches/batch-status";
import { dayIn } from "../batches/event-time";

// The rules of a run (T15): batches that go through flower together. Used in the browser and on the
// server, and tested without either.

/** The database has the same limit (runs_name_length). */
export const MAX_RUN_NAME = 60;

/** Why a run's name can't be saved, or undefined if it can. */
export function runNameError(name: string): string | undefined {
  if (!name) return "Give the run a name.";
  if (name.length > MAX_RUN_NAME) return `A run's name can't be longer than ${MAX_RUN_NAME} characters.`;
  return undefined;
}

type Standing = { stage?: Stage; plantCount: number; isAutoflower: boolean };

export type FlipCheck =
  | "flip"
  /** In flower or past it already, maybe flipped on another phone. It never gets a second flip here. */
  | "already flipped"
  | "no plants"
  /** It flowers by age, so it logs its own "Started flowering" instead. */
  | "autoflower"
  | "archived";

/** Whether a batch can be flipped along with its run, from how it stands right now. */
export function flipCheck({ stage, plantCount, isAutoflower }: Standing): FlipCheck {
  if (stage === "Archived") return "archived";
  if (stage === "Flower" || stage === "Drying" || isPutAway(stage)) return "already flipped";
  if (isAutoflower) return "autoflower";
  return plantCount === 0 ? "no plants" : "flip";
}

/**
 * Whether it starts ticked in the flip form: only plants in veg. A seedling or clone in the run
 * can be flipped too, but it's rarely what's meant, and a mother usually stays in veg.
 */
export function flipsAtFirst(b: Standing & { isMother: boolean }): boolean {
  return flipCheck(b) === "flip" && b.stage === "Veg" && !b.isMother;
}

/** Why a batch can't be flipped on the picked day: its stage now only started after it. */
export function beforeStageError(stage: Stage | undefined, startedOn: string, isEstimated: boolean): string {
  const [what, only] =
    stage === "Veg"
      ? ["went to veg", "only went to veg"]
      : stage === "Clone"
        ? ["was cloned", "was only cloned"]
        : stage === "Seedling"
          ? ["was sown", "was only sown"]
          : ["started this stage", "only started this stage"];
  return isEstimated
    ? `it ${what} later than that, on ${startedOn}, but that date is only a guess. Fix it first with "Fix a mistake" on the batch, or pick another date.`
    : `it ${only} on ${startedOn}. Pick a later date, or untick it.`;
}

/** The stage events a run's page can give another date. A harvest can take a move along, so it isn't here. */
export const RUN_DATE_STEPS = ["to_veg", "flipped", "flowering"] as const satisfies readonly SharedStep[];

export type RunDate = {
  eventId: string;
  /** The batch it was logged on: the split original's, for a batch split off after it. */
  batchId: string;
  type: (typeof RUN_DATE_STEPS)[number];
  occurredAt: Date;
  isEstimated: boolean;
};

/**
 * A run's stage dates, one group per event and day (`timeZone`), oldest first, e.g. "Flipped Dec 3":
 * 8 batches. An event that several batches carry over from the same split is in it once. An exact date
 * comes first in its group, since fixing it can take the guesses along, but never the other way round.
 */
export function runDateGroups<T extends RunDate>(dates: T[], timeZone: string): T[][] {
  const groups = new Map<string, Map<string, T>>();
  for (const d of dates.toSorted((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())) {
    const key = `${RUN_DATE_STEPS.indexOf(d.type)} ${dayIn(timeZone, d.occurredAt)}`;
    const group = groups.get(key) ?? new Map<string, T>();
    groups.set(key, group.set(d.eventId, group.get(d.eventId) ?? d));
  }
  return [...groups]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([, group]) => [...group.values()].toSorted((a, b) => Number(a.isEstimated) - Number(b.isEstimated)));
}

/** True once nothing in the run grows or dries any more. An empty run isn't finished, it's new. */
export function isFinished(batches: { stage?: Stage }[]): boolean {
  return batches.length > 0 && batches.every((b) => isPutAway(b.stage) || b.stage === "Archived");
}

/** What the "edited" event says when a batch goes in or out of a run. */
export function runEditText({ from, to }: { from?: string; to?: string }): string {
  return to ? `Added to run "${to}".` : `Taken out of run "${from}".`;
}

type InRun = { runId: string | null; runName: string | null };

/**
 * What undoing a split does to runs (T238), or undefined if nothing: the original comes back in the run
 * it was in at the split, wherever the new batches went since.
 */
export function undoSplitRuns(original: InRun, parts: (InRun & { label: string })[]): string | undefined {
  const moved = parts.filter((p) => p.runId !== original.runId);
  if (moved.length === 0) return undefined;
  const now = moved.map((p) => `"${p.label}" is ${p.runId ? `in ${p.runName} now` : "in no run now"}.`).join(" ");
  return `${now} The plants go back to ${original.runId ? original.runName : "being in no run"}.`;
}

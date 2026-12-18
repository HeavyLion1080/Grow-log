import type { Origin } from "@/db/origins";
import { pickedTime } from "./event-time";
import {
  existingEvents,
  originOfStage,
  type CurrentStage,
  type ExistingEvent,
  type StepDates,
} from "./existing-steps";

// Works out a new batch's first events without saving anything. Pure, so the forms' server actions
// and the one-time import (scripts/import-grow.mts) can share it, and it can be tested.

/** How a new batch starts: on one day, or already growing with a date for each step so far. */
export type FirstSteps =
  | { kind: "new"; day: string }
  | { kind: "existing"; stage: CurrentStage; dates: StepDates };

/** Why the stage a batch is in now doesn't fit how it started, e.g. a clone that's a seedling. */
export function stageOriginError(stage: CurrentStage, origin: Origin): string | undefined {
  if ((originOfStage(stage) ?? origin) !== origin) {
    return "That stage doesn't match how the batch started.";
  }
  return undefined;
}

/**
 * A new batch's first events, oldest first: just the start and the move, or every step up to its
 * current stage if the batch is already growing.
 */
export function firstEvents({
  steps,
  origin,
  isAutoflower,
  timeZone,
}: {
  steps: FirstSteps;
  origin: Origin;
  isAutoflower: boolean;
  timeZone: string;
}): { events: ExistingEvent[]; error?: undefined } | { events?: undefined; error: string } {
  if (steps.kind === "existing") {
    const mismatch = stageOriginError(steps.stage, origin);
    if (mismatch) return { error: mismatch };
    return existingEvents({ stage: steps.stage, origin, isAutoflower, dates: steps.dates, timeZone });
  }

  const { occurredAt, error } = pickedTime(steps.day, timeZone);
  if (error !== undefined) return { error };
  const start = origin === "seed" ? "sown" : "cloned";
  return {
    events: ([start, "moved"] as const).map((type) => ({
      type,
      occurredAt,
      isEstimated: false,
      notes: null,
    })),
  };
}

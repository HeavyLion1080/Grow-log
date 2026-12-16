import type { EventType } from "@/db/event-types";
import { stageAfter } from "./batch-status";
import { dayNumber, hasDayCount, weekNumber, type Clock } from "./day-counter";
import { knownDate, type StepDate } from "./existing-steps";

// Which day flower is counted from, since growers don't all use the same one.
const COUNTED_FROM: Partial<Record<EventType, string>> = {
  flipped: "the flip",
  flowering: "first pistils",
};

/**
 * What a guess comes out to, e.g. "About Nov 25, flower day 22 (week 4), counted from the flip".
 * Undefined for an exact or unknown date, and while the number isn't valid.
 * `startsStage` says if an event on that day starts the batch's current stage, and which event it
 * is. Without it, or if it returns undefined, only the date is given.
 */
export function guessPreview(
  date: StepDate,
  clock: Clock,
  startsStage?: (day: string) => EventType | undefined,
): string | undefined {
  // No day yet on the server, which doesn't know the device's.
  if (!clock.today || (date.kind !== "ago" && date.kind !== "weeks")) return undefined;
  const known = knownDate(date, clock.timeZone);
  if (known.error !== undefined) return undefined;

  const isThisYear = known.day.slice(0, 4) === clock.today.slice(0, 4);
  // The day itself, not the moment it's saved at, so the time zone can't change it.
  const about = `About ${new Date(`${known.day}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: isThisYear ? undefined : "numeric",
    timeZone: "UTC",
  })}`;

  const type = startsStage?.(known.day);
  const stage = type && stageAfter(type);
  if (!stage || !hasDayCount(stage)) return about;
  const day = dayNumber(known.pickedAt, clock);
  const from = COUNTED_FROM[type];
  return `${about}, ${stage.toLowerCase()} day ${day} (week ${weekNumber(day)})${from ? `, counted from ${from}` : ""}`;
}

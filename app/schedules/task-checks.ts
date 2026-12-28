import { CHECK_INS, COUNTS_FROM, type CheckIn, type CountsFrom } from "../../db/schedule-types";
import { readTraining } from "../batches/follow-ups";
import { weekNumber } from "../batches/day-counter";

// What a schedule and its tasks can be (T17). Used in the browser and on the server. The database has
// the same limits.

export const MAX_SCHEDULE_NAME = 60;
export const MAX_TASK_NAME = 100;
export const MAX_TASK_DAY = 300;
export const MAX_EVERY_DAYS = 60;

export type TaskDays = {
  countsFrom: CountsFrom;
  day: number;
  untilDay: number | null;
  everyDays: number | null;
};
export type TaskFields = TaskDays & { name: string;
  checkIn: CheckIn;
  /** One-time tasks only, if ticking it is a training (T27): what's done. */
  training: string | null;
  /** Repeating tasks only, not daily: ticking it is also noted on each batch (T243). */
  onBatches: boolean;
};

export function scheduleNameError(name: string): string | undefined {
  if (!name) return "Give the schedule a name.";
  if (name.length > MAX_SCHEDULE_NAME) {
    return `A schedule's name can't be longer than ${MAX_SCHEDULE_NAME} characters.`;
  }
  return undefined;
}

/** Reads the task form. `repeats` is "once" or "repeat". */
export function readTask(get: (name: string) => string): { task: TaskFields; error?: undefined } | { task?: undefined; error: string } {
  const name = get("name").trim();
  const from = COUNTS_FROM.find((c) => c === get("countsFrom"));
  const checkIn = CHECK_INS.find((c) => c === get("checkIn"));
  if (!name) return { error: "Say what the task is." };
  if (name.length > MAX_TASK_NAME) return { error: `A task can't be longer than ${MAX_TASK_NAME} characters.` };
  if (!from) return { error: "Pick what the day counts from." };
  if (!checkIn) return { error: "Pick a part of the day." };

  const whole = (text: string) => (/^\d{1,4}$/.test(text.trim()) ? Number(text) : NaN);
  const day = whole(get("day"));
  if (!(day >= 1 && day <= MAX_TASK_DAY)) return { error: `The day must be a whole number from 1 to ${MAX_TASK_DAY}.` };
  const repeats = get("repeats") === "repeat";
  const until = get("untilDay").trim();
  if (repeats && !until) return { error: "Say until which day it repeats." };
  const untilDay = until ? whole(until) : null;
  // Back from the harvest it runs from the higher number to the lower one (T240).
  if (from === "harvest" && untilDay !== null && untilDay >= 1 && untilDay < day) return readTask((n) => (n === "day" ? until : n === "untilDay" ? String(day) : get(n)));
  if (untilDay !== null && !(untilDay >= day && untilDay <= MAX_TASK_DAY)) {
    return { error: `The last day must be a whole number from ${day} to ${MAX_TASK_DAY}.` };
  }
  if (repeats && untilDay === day) return { error: "A repeating task needs a later last day." };
  const everyDays = repeats ? whole(get("everyDays")) : null;
  if (everyDays !== null && !(everyDays >= 1 && everyDays <= MAX_EVERY_DAYS)) {
    return { error: `Every how many days must be a whole number from 1 to ${MAX_EVERY_DAYS}.` };
  }
  // Only a one-time task is ticked on each batch.
  const training = !repeats && get("detail") ? readTraining(get) : { value: null, error: undefined };
  if (training.error !== undefined) return { error: training.error };
  const onBatches = repeats && get("onBatches") === "on";
  if (onBatches && everyDays === 1) return { error: "A daily task isn't noted on each batch, or their timelines fill up. Untick that, or repeat it less often." };
  return { task: { name, onBatches, training: training.value, countsFrom: from, checkIn, day, untilDay: untilDay === day ? null : untilDay, everyDays } };
}

/** True if a changed task comes due on other days, so what it missed before doesn't count (T19). */
export function daysChanged(a: TaskDays, b: TaskDays): boolean {
  return (
    a.countsFrom !== b.countsFrom || a.day !== b.day || a.untilDay !== b.untilDay || a.everyDays !== b.everyDays
  );
}

/** The task as it was when a form opened, to refuse a save if it changed since. */
export function taskValues({ name, countsFrom, checkIn, day, untilDay, everyDays, training, onBatches }: TaskFields): string {
  return JSON.stringify([name, countsFrom, checkIn, day, untilDay, everyDays, training, onBatches]);
}

/**
 * A task that counts back from the harvest, with its days counted up instead, from 301 days before the
 * expected harvest (T240), so everything else works them out like any other. Mirroring it again gives
 * the task as it was. The day itself is 302.
 */
export const HARVEST_DAY = 302;
export function mirrored<T extends TaskDays>(task: T): T {
  if (task.countsFrom !== "harvest") return task;
  return { ...task, day: HARVEST_DAY - (task.untilDay ?? task.day), untilDay: task.untilDay === null ? null : HARVEST_DAY - task.day };
}

const STAGE_WORDS: Record<Exclude<CountsFrom, "sown" | "harvest">, string> = { veg: "Veg", flower: "Flower", clone: "Clone", drying: "Drying", dried: "Dried" };

/** "Flower day 21 to 23", "Day 21 since sown" or "7 days before harvest". A harvest's days are mirrored ones. */
export function countedDays(from: CountsFrom, low: number, high = low): string {
  if (from === "harvest") {
    const [first, last] = [HARVEST_DAY - low, HARVEST_DAY - high];
    if (first <= 0) return first === 0 && last === 0 ? "Expected harvest day" : "Past the expected harvest";
    return `${first}${last < first ? ` to ${Math.max(last, 0)}` : ""} ${first === 1 ? "day" : "days"} before harvest`;
  }
  const days = `${low}${high > low ? ` to ${high}` : ""}`;
  return from === "sown" ? `Day ${days} since sown` : `${STAGE_WORDS[from]} day ${days}`;
}

/** When a task is due, e.g. "Flower day 18 to 24 (weeks 3 to 4)" or "Every day, flower day 1 to 63". */
export function taskWhen({ countsFrom, day, untilDay, everyDays }: TaskDays): string {
  const to = untilDay ?? day;
  const [first, last] = [weekNumber(day), weekNumber(to)];
  const weeks = first === last ? `week ${first}` : `weeks ${first} to ${last}`;
  const range = to === day ? `day ${day}` : `day ${day} to ${to}`;
  const text =
    countsFrom === "harvest"
      ? `${to === day ? "" : `${to} to `}${day} ${to === 1 ? "day" : "days"} before harvest`
      : countsFrom === "sown" ? `${range} since sown (${weeks})` : `${countsFrom} ${range} (${weeks})`;
  if (everyDays !== null) return `Every ${everyDays === 1 ? "day" : `${everyDays} days`}, ${text}`;
  return text[0].toUpperCase() + text.slice(1);
}

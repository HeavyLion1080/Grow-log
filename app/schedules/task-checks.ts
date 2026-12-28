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
  return { task: { name, training: training.value, countsFrom: from, checkIn, day, untilDay: untilDay === day ? null : untilDay, everyDays } };
}

/** True if a changed task comes due on other days, so what it missed before doesn't count (T19). */
export function daysChanged(a: TaskDays, b: TaskDays): boolean {
  return (
    a.countsFrom !== b.countsFrom || a.day !== b.day || a.untilDay !== b.untilDay || a.everyDays !== b.everyDays
  );
}

/** The task as it was when a form opened, to refuse a save if it changed since. */
export function taskValues({ name, countsFrom, checkIn, day, untilDay, everyDays, training }: TaskFields): string {
  return JSON.stringify([name, countsFrom, checkIn, day, untilDay, everyDays, training]);
}

/** "Flower day 21", or "Day 21 since sown", like the rest of the app says it. */
export function countedDay(from: CountsFrom, day: number): string {
  return from === "sown" ? `Day ${day} since sown` : `${from === "veg" ? "Veg" : "Flower"} day ${day}`;
}

/** When a task is due, e.g. "Flower day 18 to 24 (weeks 3 to 4)" or "Every day, flower day 1 to 63". */
export function taskWhen({ countsFrom, day, untilDay, everyDays }: TaskDays): string {
  const to = untilDay ?? day;
  const [first, last] = [weekNumber(day), weekNumber(to)];
  const weeks = first === last ? `week ${first}` : `weeks ${first} to ${last}`;
  const range = to === day ? `day ${day}` : `day ${day} to ${to}`;
  const text =
    countsFrom === "sown" ? `${range} since sown (${weeks})` : `${countsFrom} ${range} (${weeks})`;
  if (everyDays !== null) return `Every ${everyDays === 1 ? "day" : `${everyDays} days`}, ${text}`;
  return text[0].toUpperCase() + text.slice(1);
}

import { dayRangeTime } from "../rooms/readings";

// Jobs a room repeats, e.g. "Calibrate pH pen, every 14 days" (T239). Plain functions, safe for client
// components.

export const MAX_CHORE_NAME = 100;
export const MAX_CHORE_DAYS = 365;

export type Chore = {
  id: string;
  roomId: string;
  roomName: string;
  name: string;
  everyDays: number;
  /** YYYY-MM-DD, the day it's first due. */
  firstDay: string;
  /** The newest check, done or skipped. */
  last?: { id: string; day: string; isSkipped: boolean };
};

/** The day it's due next: so many days after it was really done, not after it was due. */
export function choreDue({ last, everyDays, firstDay }: Pick<Chore, "last" | "everyDays" | "firstDay">): string {
  if (!last) return firstDay;
  return addDays(last.day, everyDays);
}

const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** For a chore done in the evening and ticked the next morning. */
export const dayBefore = (day: string) => addDays(day, -1);

/** What's due by today, the longest overdue first, and what was ticked today. */
export function dueChores(chores: Chore[], today: string): { due: { chore: Chore; day: string }[]; done: Chore[] } {
  return {
    due: chores
      .map((chore) => ({ chore, day: choreDue(chore) }))
      .filter((c) => c.day <= today)
      .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)),
    done: chores.filter((c) => c.last?.day === today && choreDue(c) > today),
  };
}

export const everyText = (days: number) => (days === 1 ? "every day" : `every ${days} days`);

export function readChore(get: (name: string) => string): { values: { name: string; everyDays: number }; error?: undefined } | { values?: undefined; error: string } {
  const name = get("name").trim();
  if (!name) return { error: "Say what the chore is." };
  if (name.length > MAX_CHORE_NAME) return { error: `A chore can't be longer than ${MAX_CHORE_NAME} characters.` };
  const everyDays = /^\d{1,3}$/.test(get("everyDays").trim()) ? Number(get("everyDays")) : 0;
  if (everyDays < 1 || everyDays > MAX_CHORE_DAYS) return { error: `Every how many days must be a whole number from 1 to ${MAX_CHORE_DAYS}.` };
  return { values: { name, everyDays } };
}

/** The first day it's due: today, later, or a while back if it's late already. */
export function firstDayError(day: string): string | undefined {
  return dayRangeTime(day) ? undefined : "Pick a valid date for when it's due first.";
}

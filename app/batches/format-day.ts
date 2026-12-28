// How every date and time in the app is written (T211), so all pages show them the same way, and
// `format-day.test.ts` fails if a page formats its own. A plain file, so the server can use the
// calendar-day ones in its messages. The rest follow the device, so call them in the browser.

const DAY = { month: "short", day: "numeric", year: "numeric" } as const;

/** A moment's day on the grower's device, e.g. "Oct 6, 2026". */
export function formatDay(at: Date): string {
  return at.toLocaleDateString("en-US", DAY);
}

/** A calendar day (YYYY-MM-DD), e.g. "Dec 2, 2026". The day itself, so the time zone can't change it. */
export function formatCalendarDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { ...DAY, timeZone: "UTC" });
}

/** A time on the grower's device, e.g. "6:40 PM". */
export function formatTime(at: Date): string {
  return at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

/** A moment's 24-hour clock time in a time zone, e.g. "18:40", to compare with, not to show. */
export function clockIn(timeZone: string, at: Date): string {
  return at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone });
}

/** A day and time on the grower's device, e.g. "Dec 22, 2026, 6:40 PM". */
export function formatDayTime(at: Date): string {
  return `${formatDay(at)}, ${formatTime(at)}`;
}

/**
 * "Dec 24", the device's day, only to start a follow-up under an event's notes with (T172). It's
 * the grower's own text from then on, and `isOnlyDayPrefix` tells it apart from a real note.
 */
export function shortDay(at: Date): string {
  return at.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

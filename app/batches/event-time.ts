/** One per time zone, since making one is slow and Today asks for thousands of days (T18). */
const dayFormats = new Map<string, Intl.DateTimeFormat>();

/** The calendar day (YYYY-MM-DD) of a moment in a time zone. Throws if the zone isn't real. */
export function dayIn(timeZone: string, moment: Date): string {
  let format = dayFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    dayFormats.set(timeZone, format);
  }
  const parts = format.formatToParts(moment);
  const get = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/**
 * Turns a picked day (YYYY-MM-DD) into noon UTC, which is the same calendar day
 * in every US time zone. Returns undefined if it isn't a real date.
 */
function noonUtc(day: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  const date = new Date(`${day}T12:00:00Z`);
  // Rejects days like Feb 30, which would otherwise be invalid or roll over.
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day) return undefined;
  return date;
}

/**
 * When an event happened, from the day picked on the grower's device.
 * Today means right now. An earlier day has no known time, so it gets noon UTC.
 */
export function pickedTime(
  day: string,
  timeZone: string,
): { occurredAt: Date; error?: undefined } | { occurredAt?: undefined; error: string } {
  const noon = noonUtc(day);
  if (!noon) return { error: "Pick a valid date." };

  const now = new Date();
  let today: string;
  try {
    today = dayIn(timeZone, now);
  } catch {
    return { error: "Couldn't read this device's time zone." };
  }
  if (day > today) return { error: "The date can't be in the future." };
  return { occurredAt: day === today ? now : noon };
}

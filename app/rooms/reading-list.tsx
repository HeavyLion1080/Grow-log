"use client";

import { formatCalendarDay, formatTime } from "../batches/format-day";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { removeReading } from "./reading-actions";
import { ReadingParts } from "./reading-parts";
import { readingAgeText, readingDay, type RoomReading } from "./readings";
import { RemoveButton } from "./remove-button";
import { measuresFor, partsOf, targetAt, targetOn, type Part, type Target } from "./targets";

/** One line per spot reading, and one for a day's low and high. */
type Line = { id: string; label: string; parts: Part[]; sortKey: number };

/** The lines of one day, the newest first and the day's low and high on top. */
function linesOf(list: RoomReading[], targets: Target[], day: string, isDrying: boolean): Line[] {
  const measures = measuresFor(isDrying, [targetOn(targets, list[0].roomId, day)]);
  const timeZone = deviceTimeZone();
  const lines: Line[] = list
    .filter((r) => r.kind === "spot")
    .map((r) => ({
      id: r.id,
      label: formatTime(r.takenAt),
      parts: partsOf([{ reading: r, target: targetAt(targets, r, timeZone) }], measures),
      sortKey: r.takenAt.getTime(),
    }));
  const range = list.filter((r) => r.kind !== "spot");
  if (range.length > 0) {
    const parts = partsOf(range.map((reading) => ({ reading, target: targetAt(targets, reading, timeZone) })), measures);
    lines.push({ id: range[0].id, label: "Low and high", parts, sortKey: Infinity });
  }
  return lines.sort((a, b) => b.sortKey - a.sortKey);
}

type Judged = { readings: RoomReading[]; targets: Target[]; isDrying: boolean };

/** A room's readings by day, newest first, each with a Remove button. Days follow the device. */
export function ReadingList({ readings, targets, isDrying }: Judged) {
  const timeZone = deviceTimeZone();
  const byDay = new Map<string, RoomReading[]>();
  for (const r of readings) {
    const day = readingDay(r, timeZone);
    byDay.set(day, [...(byDay.get(day) ?? []), r]);
  }
  const days = [...byDay.keys()].sort().reverse();

  return (
    <ul className="flex flex-col gap-4">
      {days.map((day) => (
        <li key={day} className="flex flex-col gap-1">
          <h3 className="font-medium">{formatCalendarDay(day)}</h3>
          <ul className="flex flex-col gap-1">
            {linesOf(byDay.get(day)!, targets, day, isDrying).map((line) => (
                <li
                  key={line.id}
                  className="flex flex-wrap items-center justify-between gap-x-2 text-sm"
                >
                  <span>
                    {line.label} · <ReadingParts parts={line.parts} />
                  </span>
                  <RemoveButton
                    what="reading"
                    confirmText="It's hidden, not deleted, and can be typed again."
                    remove={() => {
                      const data = new FormData();
                      data.set("id", line.id);
                      return removeReading(data);
                    }}
                  />
                </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/** When a room's newest reading was, e.g. "Dec 31, 2026, 3:15 PM", and how old it is from 2 days back. */
export function latestWhen(newest: RoomReading, today: string): { day: string; when: string; age?: string } {
  const day = readingDay(newest, deviceTimeZone());
  const at = newest.kind === "spot" ? formatTime(newest.takenAt) : "low and high";
  return { day, when: `${formatCalendarDay(day)}, ${at}`, age: readingAgeText(day, today) };
}

/**
 * A room's newest reading in one line, e.g. "Latest: Dec 31, 2026, 3:15 PM · 64.2°F · 58% · dew point
 * 49.1°F", with VPD instead in a room that isn't for drying. A day's low and high show together.
 * From 2 days back it's dimmed and says how old it is, e.g. "(3 days ago)" (T175), so an old
 * reading isn't read as the room now.
 */
export function LatestReading({ readings, targets, isDrying }: Judged) {
  const today = useToday();
  const [newest] = readings;
  if (!newest || !today) return null;
  const { day, when, age } = latestWhen(newest, today);
  const parts = partsOf(
    readings.map((reading) => ({ reading, target: targetAt(targets, reading, deviceTimeZone()) })),
    measuresFor(isDrying, [targetOn(targets, newest.roomId, day)]),
  );
  return (
    <p
      className={`text-sm ${age ? "text-zinc-400 dark:text-zinc-500" : "text-zinc-600 dark:text-zinc-400"}`}
    >
      Latest: {when} · <ReadingParts parts={parts} />
      {age && ` ${age}`}
    </p>
  );
}

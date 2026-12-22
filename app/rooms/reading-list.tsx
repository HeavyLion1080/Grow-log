"use client";

import { formatDay } from "../batches/moved-start-note";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { removeReading } from "./reading-actions";
import { readingAgeText, readingDay, spotText, valuesText, type RoomReading } from "./readings";
import { RemoveButton } from "./remove-button";

const timeText = (d: Date) =>
  d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
/** A calendar day (YYYY-MM-DD) as "Dec 31, 2026". Noon UTC is that day in every US time zone. */
export const dayText = (day: string) => formatDay(new Date(`${day}T12:00:00Z`));

/** One line per spot reading, and one for a day's low and high. */
type Line = { id: string; text: string; sortKey: number };

function linesOf(list: RoomReading[]): Line[] {
  const low = list.find((r) => r.kind === "day_low");
  const high = list.find((r) => r.kind === "day_high");
  const lines: Line[] = list
    .filter((r) => r.kind === "spot")
    .map((r) => ({
      id: r.id,
      text: `${timeText(r.takenAt)} · ${spotText(r)}`,
      sortKey: r.takenAt.getTime(),
    }));
  const pair = low ?? high;
  if (pair) {
    const text = [
      low && `Low ${valuesText(low)}`,
      high && `high ${valuesText(high)}`,
    ]
      .filter(Boolean)
      .join(", ");
    // The day's range goes first.
    lines.unshift({ id: pair.id, text: `Day: ${text}`, sortKey: Infinity });
  }
  return lines;
}

/** A room's readings by day, newest first, each with a Remove button. Days follow the device. */
export function ReadingList({ readings }: { readings: RoomReading[] }) {
  // Empty on the server, which doesn't know the device's time zone.
  const today = useToday();
  if (!today) return <p className="text-zinc-500">Loading readings…</p>;
  if (readings.length === 0)
    return <p className="text-zinc-500">No readings yet.</p>;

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
          <h3 className="font-medium">{dayText(day)}</h3>
          <ul className="flex flex-col gap-1">
            {linesOf(byDay.get(day)!)
              .sort((a, b) => b.sortKey - a.sortKey)
              .map((line) => (
                <li
                  key={line.id}
                  className="flex flex-wrap items-center justify-between gap-x-2 text-sm"
                >
                  <span>{line.text}</span>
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

/**
 * A room's newest reading in one line, e.g. "Latest: Dec 31, 3:15 PM · 64.2°F · 58% · dew point
 * 49.1°F". A day's low and high show together. From 2 days back it's dimmed and says how old it
 * is, e.g. "(3 days ago)" (T175), so an old reading isn't read as the room now.
 */
export function LatestReading({ readings }: { readings: RoomReading[] }) {
  const today = useToday();
  const [newest] = readings;
  if (!newest || !today) return null;
  const readOn = readingDay(newest, deviceTimeZone());
  const day = dayText(readOn);
  const age = readingAgeText(readOn, today);
  const text =
    newest.kind === "spot"
      ? `${day}, ${timeText(newest.takenAt)} · ${spotText(newest)}`
      : `${day}, ${linesOf(readings.filter((r) => r.kind !== "spot"))
          .map((l) => l.text.replace(/^Day: /, ""))
          .join("")}`;
  return (
    <p
      className={`text-sm ${age ? "text-zinc-400 dark:text-zinc-500" : "text-zinc-600 dark:text-zinc-400"}`}
    >
      Latest: {text}
      {age && ` ${age}`}
    </p>
  );
}

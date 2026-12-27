"use client";

import Link from "next/link";
import { stageConditions, type HistoryEvent, type StageConditions, type ZoneRoom } from "../../rooms/conditions";
import { ReadingParts } from "../../rooms/reading-parts";
import type { RoomReading } from "../../rooms/readings";
import type { Target } from "../../rooms/targets";
import { tapLinkClass } from "../../tap-size";
import { EstimatedTag } from "../estimated-tag";
import { formatCalendarDay } from "../format-day";
import { deviceTimeZone, useToday } from "../use-today";
import { joinStages } from "./day-counts";

const daysText = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** "Drying room" or "Flower room and Drying room". */
const roomNames = (names: string[]) =>
  names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/**
 * The air of the rooms a batch was in, stage by stage, the newest first (T22; the dry since T28b).
 * Days follow the device's calendar, so this is worked out in the browser.
 */
export function RoomConditions({
  history,
  zoneRooms,
  readings,
  targets,
}: {
  history: HistoryEvent[];
  zoneRooms: ZoneRoom[];
  readings: RoomReading[];
  targets: Target[];
}) {
  const today = useToday();
  if (!today) return <p className="text-zinc-500">Loading room conditions…</p>;
  const stages = stageConditions(history, zoneRooms, readings, { today, timeZone: deviceTimeZone() }, targets);
  return (
    <ul className="flex flex-col divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
      {stages.toReversed().map((s, i) => (
        <li key={stages.length - i} className="flex flex-col gap-1 py-3 first:pt-0">
          <Stage stage={s} />
        </li>
      ))}
    </ul>
  );
}

function Stage({ stage: s }: { stage: StageConditions }) {
  const names = roomNames(s.rooms.map((r) => r.roomName));
  const to = s.isCurrent ? "now" : formatCalendarDay(s.endDay);
  return (
    <>
      <p>
        <span className="font-medium">{joinStages(s.stages)}</span> ·{" "}
        {s.startDay ? `${formatCalendarDay(s.startDay)} to ${to}` : `start date unknown, to ${to}`}
        {s.startDay && s.isEstimated && <EstimatedTag />}
      </p>
      {/* Started and ended on one day, so that day is the next stage's, e.g. a stand-in start. */}
      {s.days.length === 0 ? null : s.rooms.length === 0 ? (
        <p className="text-zinc-500">No move logged by then, so its room isn&apos;t known.</p>
      ) : s.daysWithReadings === 0 ? (
        <p className="text-zinc-500">No readings from {names}.</p>
      ) : (
        <>
          <p>
            <ReadingParts parts={s.parts} />
          </p>
          <p className="text-zinc-600 dark:text-zinc-400">
            {/* No total from a start that isn't known. */}
            Readings on {s.length === undefined ? "" : `${s.daysWithReadings} of `}
            {daysText(s.length === undefined ? s.daysWithReadings : s.days.length)}, from {names}.
            {s.daysOff > 0 && ` Off target on ${daysText(s.daysOff)}.`}
          </p>
          <details>
            <summary>Day by day</summary>
            <ul className="flex flex-col gap-1">
              {s.days
                .map((d, i) => ({ ...d, number: i + 1 }))
                .filter((d) => d.rooms.some((r) => r.readings.length > 0))
                .toReversed()
                .map(({ day, rooms, number }) => (
                  <li key={day}>
                    <span className="font-medium">
                      {/* No day number from an unknown start, and the last day of a stage that ended isn't counted. */}
                      {s.length !== undefined && (number <= s.length ? `Day ${number} · ` : "Last day · ")}
                      {formatCalendarDay(day)}
                    </span>
                    {rooms
                      .filter((r) => r.readings.length > 0)
                      .map((room) => (
                        <span key={room.roomId}>
                          {" · "}
                          <Link href={`/rooms/${room.roomId}`} className={tapLinkClass}>
                            {room.roomName}
                          </Link>
                          {room.isEstimated && <EstimatedTag />}
                          {": "}
                          <ReadingParts parts={room.parts} />
                        </span>
                      ))}
                  </li>
                ))}
            </ul>
          </details>
        </>
      )}
    </>
  );
}

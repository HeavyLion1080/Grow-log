"use client";

import Link from "next/link";
import { formatCalendarDay } from "../format-day";
import {
  conditionsText,
  dryConditions,
  rangeText,
  type HistoryEvent,
  type RoomReading,
  type ZoneRoom,
} from "../../rooms/readings";
import { EstimatedTag } from "../estimated-tag";
import { deviceTimeZone, useToday } from "../use-today";
import { tapLinkClass } from "../../tap-size";

const daysText = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** "Drying room" or "Flower room and Drying room". */
const roomNames = (names: string[]) =>
  names.length <= 1
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/**
 * The temp and humidity of the rooms a batch was in during its latest dry (T28b), by its moves.
 * Days follow the device's calendar, so this is worked out in the browser.
 */
export function DryConditions({
  history,
  zoneRooms,
  readings,
}: {
  history: HistoryEvent[];
  zoneRooms: ZoneRoom[];
  readings: RoomReading[];
}) {
  const today = useToday();
  if (!today) return <p className="text-zinc-500">Loading dry conditions…</p>;
  const dry = dryConditions(history, zoneRooms, readings, {
    today,
    timeZone: deviceTimeZone(),
  });
  if (!dry) return null;

  const span = dry.isDrying
    ? `Drying since ${formatCalendarDay(dry.startDay)}, dry day ${dry.length}`
    : `${formatCalendarDay(dry.startDay)} to ${formatCalendarDay(dry.endDay)}, ${daysText(dry.length)}`;
  const names = dry.rooms.map((r) => r.roomName);

  return (
    <div className="flex flex-col gap-2 text-sm">
      <p>
        {span}
        {dry.isEstimated && <EstimatedTag />}
      </p>
      {dry.rooms.length === 0 ? (
        <p className="text-zinc-500">
          No move logged, so the room it dried in isn&apos;t known.
        </p>
      ) : dry.daysWithReadings === 0 ? (
        <p className="text-zinc-500">
          No readings from {roomNames(names)} during its dry.
        </p>
      ) : (
        <>
          <p>
            {[
              dry.temp && `Temp ${rangeText(dry.temp, "temp")}`,
              dry.humidity && `Humidity ${rangeText(dry.humidity, "humidity")}`,
              // Spot readings only (T151), so a dry with only daily lows and highs has none.
              dry.dewPoint && `Dew point ${rangeText(dry.dewPoint, "temp")}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="text-zinc-600 dark:text-zinc-400">
            Readings on {dry.daysWithReadings} of the{" "}
            {daysText(dry.days.length)} below, from {roomNames(names)}.
          </p>
          <ul className="flex flex-col gap-1">
            {dry.days
              .map((d, i) => ({ ...d, number: i + 1 }))
              .toReversed()
              .map(({ day, rooms, number }) => (
                <li key={day}>
                  <span className="font-medium">
                    {/* The day the dry ended belongs to the next stage, like on Day counts. */}
                    {!dry.isDrying && number === dry.days.length
                      ? "Last day"
                      : `Day ${number}`}{" "}
                    · {formatCalendarDay(day)}
                  </span>
                  {rooms.map((room) => (
                    <span key={room.roomId}>
                      {" · "}
                      <Link
                        href={`/rooms/${room.roomId}`}
                        className={tapLinkClass}
                      >
                        {room.roomName}
                      </Link>
                      {room.isEstimated && <EstimatedTag />}
                      {": "}
                      {room.readings.length > 0 ? (
                        conditionsText(room.readings)
                      ) : (
                        <span className="text-zinc-500">no readings</span>
                      )}
                    </span>
                  ))}
                </li>
              ))}
          </ul>
        </>
      )}
    </div>
  );
}

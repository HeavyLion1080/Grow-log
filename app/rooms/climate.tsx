"use client";

import Link from "next/link";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { tapLinkClass } from "../tap-size";
import { firstDayOf, inRange, RANGES, type RangeName } from "./climate-chart";
import { ClimateGraph } from "./climate-graph";
import { latestWhen, ReadingList } from "./reading-list";
import type { RoomReading } from "./readings";
import { limitsOf, limitsText, MEASURE_NAMES, MEASURES, partsOf, targetOn, type Target } from "./targets";

/** The room's newest reading as big numbers, each against its target (T21, T86). */
export function NowTiles({ readings, targets }: { readings: RoomReading[]; targets: Target[] }) {
  const today = useToday();
  const [newest] = readings;
  if (!newest || !today) return null;
  const { day, when, age } = latestWhen(newest, today);
  const target = targetOn(targets, newest.roomId, day);
  const parts = partsOf(readings.map((reading) => ({ reading, target })), MEASURES);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-zinc-500">
        Latest: {when} {age}
      </p>
      <dl className="grid grid-cols-2 gap-2">
        {parts.map(({ measure, text, off }) => {
          const limits = limitsText(measure, limitsOf(target, measure));
          return (
            <div key={measure} className="flex flex-col rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
              <dt className="text-sm text-zinc-500">{MEASURE_NAMES[measure]}</dt>
              <dd className={`text-xl font-semibold ${age ? "text-zinc-400 dark:text-zinc-500" : ""}`}>{text}</dd>
              {off.length > 0 && (
                <dd className="text-sm font-medium text-amber-700 first-letter:uppercase dark:text-amber-500">
                  {off.toReversed().join(" and ")} target
                </dd>
              )}
              {limits && <dd className="text-xs text-zinc-500">Target {limits}</dd>}
            </div>
          );
        })}
      </dl>
    </div>
  );
}

const rangeName = (r: RangeName) => (r === "all" ? "All" : `${r} days`);

/** The graph and the list of readings, both over the days picked in the page's link. */
export function ClimateHistory({
  roomId,
  readings,
  targets,
  isDrying,
  range,
}: {
  roomId: string;
  readings: RoomReading[];
  targets: Target[];
  isDrying: boolean;
  range: RangeName;
}) {
  // Empty on the server, which doesn't know the device's time zone.
  const today = useToday();
  const firstDay = today ? firstDayOf(range, today) : undefined;
  const shown = today ? inRange(readings, firstDay, deviceTimeZone()) : [];
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Over time</h2>
      <nav aria-label="Days shown" className="flex flex-wrap gap-x-5">
        {RANGES.map((r) => (
          <Link
            key={r}
            href={`/rooms/${roomId}?days=${r}`}
            replace
            scroll={false}
            aria-current={r === range ? "true" : undefined}
            className={`${tapLinkClass} ${r === range ? "font-semibold no-underline" : ""}`}
          >
            {rangeName(r)}
          </Link>
        ))}
      </nav>
      {!today ? (
        <p className="text-zinc-500">Loading readings…</p>
      ) : shown.length === 0 ? (
        <p className="text-zinc-500">{range === "all" ? "No readings yet." : `No readings in the last ${range} days.`}</p>
      ) : (
        <>
          <ClimateGraph readings={shown} targets={targets} isDrying={isDrying} firstDay={firstDay} today={today} />
          <ReadingList readings={shown} targets={targets} isDrying={isDrying} />
        </>
      )}
    </section>
  );
}

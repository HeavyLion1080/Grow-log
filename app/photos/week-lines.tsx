"use client";

import Link from "next/link";
import type { NotedEvent } from "@/app/batches/day-counter";
import { deviceTimeZone, useToday } from "@/app/batches/use-today";
import { tapLinkClass } from "@/app/tap-size";
import { OnePhoto } from "./photo-row";
import type { ShownPhoto } from "./photo-rules";
import { photosByWeek, weekDue } from "./weekly";

export type WeekBatch = { id: string; name: string; label: string; place?: { tableId: string; name: string }; events: NotedEvent[]; photoTimes: Date[] };

/** The tables with a batch in flower that has no photo yet this week of flower (T32), on Today. */
export function WeekPhotosDue({ batches }: { batches: WeekBatch[] }) {
  const today = useToday();
  if (!today) return null;
  const due = batches.flatMap((b) => {
    const week = weekDue(b.events, b.photoTimes, today, deviceTimeZone());
    return week && b.place ? [{ ...b, place: b.place, week }] : [];
  });
  if (due.length === 0) return null;
  const tables = [...Map.groupBy(due, (d) => d.place.tableId).values()];
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-medium">This week&apos;s flower photos</h2>
      <ul className="flex flex-col">
        {tables.map((some) => {
          const weeks = [...new Set(some.map((d) => d.week))].sort((a, b) => a - b);
          return (
            <li key={some[0].place.tableId}>
              <Link href={`/photos?table=${some[0].place.tableId}`} className={tapLinkClass}>{some[0].place.name}</Link>
              <span className="text-sm text-zinc-600 dark:text-zinc-400">
                {" "}· week {weeks.length > 1 ? `${weeks[0]} to ${weeks.at(-1)}` : weeks[0]} · {some.length === 1 ? some[0].name : `${some.length} batches`}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

type RunBatch = { id: string; name: string; label: string; events: NotedEvent[]; photos: ShownPhoto[] };

/** A run's photos side by side, week by week of flower (T32), the newest week first. */
export function RunPhotos({ batches }: { batches: RunBatch[] }) {
  const today = useToday();
  if (!today) return null;
  const weeks = photosByWeek(batches, deviceTimeZone()).toReversed();
  if (weeks.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Photos by week</h2>
      {weeks.map(({ week, shots }, i) => {
        const name = week === 0 ? "Before flower" : `Flower week ${week}`;
        return (
          // Closed ones don't load their photos.
          <details key={week} open={i === 0}>
            <summary>{name} ({shots.length})</summary>
            <ul className="mt-2 grid grid-cols-3 gap-2">
              {shots.map(({ batch, photo }) => (
                <li key={batch.id} className="flex flex-col text-sm">
                  <OnePhoto photo={photo} label={`${batch.name}, ${batch.label}, ${name}`} />
                  <span className="wrap-anywhere">{batch.name}</span>
                  <span className="text-zinc-500 wrap-anywhere">{batch.label}</span>
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </section>
  );
}

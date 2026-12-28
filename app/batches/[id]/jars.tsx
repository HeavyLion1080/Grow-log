"use client";

import { useState } from "react";
import { Buttons, useSave } from "../../save-form";
import { renameJar } from "../actions";
import { EstimatedTag } from "../estimated-tag";
import { formatDay } from "../format-day";
import { humidityAdvice, jarsOf, olderJarsOf, type Jar } from "../jars";
import { AddJar } from "../log-event-form";
import { useToday } from "../use-today";
import { formatGrams } from "../weights";
import { MAX_DETAIL } from "@/db/see-and-do";

type Limits = { jarLow: number; jarHigh: number };

/** A batch's jars in the cure (T314), each with its humidity since it was filled. */
export function Jars({ batchId, events, limits, canAdd }: { batchId: string; events: Parameters<typeof jarsOf>[0]; limits: Limits; canAdd: boolean }) {
  // Empty on the server, which doesn't know the device's time zone.
  const today = useToday();
  const jars = jarsOf(events);
  const inUse = jars.filter((j) => !j.emptied);
  const folded = [
    { title: "Emptied jars", jars: jars.filter((j) => j.emptied) },
    // By its first jar's fill, since a harvest has no name.
    ...olderJarsOf(events).map((older) => ({ title: "Jars from the harvest before", filled: older.find((j) => j.filled)?.filled?.occurredAt, jars: older })),
  ].filter((f) => f.jars.length > 0);
  if (!canAdd && folded.length === 0 && jars.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Jars</h2>
      {inUse.length === 0 && canAdd && <p className="text-sm text-zinc-500">{jars.length > 0 ? "All jars are empty." : "No jars yet."}</p>}
      {today && inUse.length > 0 && <JarList jars={inUse} limits={limits} batchId={batchId} />}
      {today &&
        folded.map((f, i) => (
          <details key={i}>
            <summary className="text-sm">
              {f.title}, {f.jars.length}
              {"filled" in f && f.filled && ` · filled ${formatDay(f.filled)}`}
            </summary>
            <JarList jars={f.jars} />
          </details>
        ))}
      {canAdd && <AddJar batchId={batchId} names={inUse.map((j) => j.name)} />}
    </section>
  );
}

/** Another name on everything logged on a jar (T336). */
function RenameJar({ batchId, name }: { batchId: string; name: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const { error, pending, submit } = useSave(renameJar, () => setIsOpen(false));
  if (!isOpen) return <button type="button" onClick={() => setIsOpen(true)} aria-label={`Rename jar ${name}`} className="self-start underline">Rename</button>;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        data.set("batchId", batchId);
        data.set("jar", name);
        submit(data);
      }}
      className="flex flex-col gap-2"
    >
      <label className="flex flex-col gap-1">
        <span className="font-medium">New name</span>
        <input name="name" required defaultValue={name} maxLength={MAX_DETAIL} className="rounded border border-zinc-300 px-3 py-2 text-base dark:border-zinc-700 dark:bg-zinc-900" />
      </label>
      <Buttons error={error} pending={pending} onClose={() => setIsOpen(false)} />
    </form>
  );
}

/** `limits` only for jars that still have flower in them: nothing to do about the others. */
function JarList({ jars, limits, batchId }: { jars: Jar[]; limits?: Limits; batchId?: string }) {
  return (
    <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
      {jars.map(({ name, filled, readings, opened, emptied }) => {
        const last = readings.at(-1);
        const lastOpened = opened.at(-1);
        const advice = last && limits && humidityAdvice(last.humidity, limits);
        return (
          <li key={name} className="flex flex-col gap-1 py-3 text-sm">
            <p className="text-base font-medium wrap-anywhere">
              {name}
              {last && ` · ${last.humidity}%`}
            </p>
            {advice && <p className="text-amber-700 dark:text-amber-500">{advice}</p>}
            <p className="text-zinc-600 dark:text-zinc-400">
              {filled ? `Filled ${formatDay(filled.occurredAt)}` : "Not known when it was filled"}
              {filled?.isEstimated && <EstimatedTag />}
              {filled?.grams !== undefined && ` with ${formatGrams(filled.grams)}`}
            </p>
            <p className="text-zinc-600 dark:text-zinc-400">
              {lastOpened
                ? `Opened ${opened.length === 1 ? "once" : `${opened.length} times`}, last on ${formatDay(lastOpened.occurredAt)}`
                : "Not opened yet"}
              {lastOpened?.isEstimated && <EstimatedTag />}
            </p>
            {emptied && (
              <p className="text-zinc-600 dark:text-zinc-400">
                Emptied {formatDay(emptied.occurredAt)}
                {emptied.isEstimated && <EstimatedTag />}
              </p>
            )}
            {readings.length > 0 && (
              <details>
                <summary aria-label={`Humidity of jar ${name}`}>
                  Humidity, {readings.length} {readings.length === 1 ? "reading" : "readings"}
                </summary>
                <ul className="text-zinc-600 dark:text-zinc-400">
                  {readings.toReversed().map((r, i) => (
                    <li key={i}>
                      {formatDay(r.occurredAt)}
                      {r.isEstimated && <EstimatedTag />}: {r.humidity}%
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {batchId && <RenameJar batchId={batchId} name={name} />}
          </li>
        );
      })}
    </ul>
  );
}

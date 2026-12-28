"use client";

import { EstimatedTag } from "../estimated-tag";
import { formatDay } from "../format-day";
import { humidityAdvice, jarsOf } from "../jars";
import { AddJar } from "../log-event-form";
import { useToday } from "../use-today";
import { formatGrams } from "../weights";

/** A batch's jars in the cure (T314), each with its humidity since it was filled. */
export function Jars({ batchId, events }: { batchId: string; events: Parameters<typeof jarsOf>[0] }) {
  // Empty on the server, which doesn't know the device's time zone.
  const today = useToday();
  const jars = jarsOf(events);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Jars</h2>
      {jars.length === 0 && <p className="text-sm text-zinc-500">No jars yet.</p>}
      {today && jars.length > 0 && (
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {jars.map(({ name, filled, readings, opened }) => {
            const last = readings.at(-1);
            const lastOpened = opened.at(-1);
            const advice = last && humidityAdvice(last.humidity);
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
              </li>
            );
          })}
        </ul>
      )}
      <AddJar batchId={batchId} names={jars.map((j) => j.name)} />
    </section>
  );
}

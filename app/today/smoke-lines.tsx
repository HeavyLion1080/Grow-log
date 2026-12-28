"use client";

import { BatchLink } from "../batches/batch-links";
import { daysBetween } from "../batches/day-counter";
import { EstimatedTag } from "../batches/estimated-tag";
import { dayIn } from "../batches/event-time";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { type SmokeDue, smokeLists } from "./smoke-due";

/** Dried batches to smoke and review (T260), a few at a time. */
export function SmokeLines({ due }: { due: SmokeDue[] }) {
  // Empty on the server, which doesn't know the device's day or time zone.
  const today = useToday();
  if (!today) return null;
  const { shown, more } = smokeLists(due.map((d) => ({ ...d, days: daysBetween(dayIn(deviceTimeZone(), d.dryAt), today) })));
  if (shown.length + more.length === 0) return null;
  const list = (some: typeof shown) => (
    <ul className="flex flex-col gap-2">
      {some.map((d) => (
        <li key={d.id}>
          <span className="font-medium wrap-anywhere">{d.name}</span> <BatchLink id={d.id} label={d.label} />
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {d.isUntried ? "Never tried" : "Tried from another batch"} · {d.days} days after dry
            {d.isEstimated && <EstimatedTag />}
            {d.score !== undefined && ` · rated ${d.score} of 10 so far`}
          </p>
        </li>
      ))}
    </ul>
  );
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-medium">Ready to smoke and review</h2>
      {list(shown)}
      {more.length > 0 && (
        <details>
          <summary>{shown.length > 0 ? `${more.length} more` : `${more.length} dried a while ago`}</summary>
          <div className="mt-2">{list(more)}</div>
        </details>
      )}
    </section>
  );
}

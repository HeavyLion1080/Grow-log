"use client";

import { samplesOf } from "../dry";
import { EstimatedTag } from "../estimated-tag";
import { formatDay } from "../format-day";
import { useToday } from "../use-today";
import { formatGrams } from "../weights";

/** Each sample weighed during the dry, and how much of its first weight is gone (T88). */
export function SampleList({ events }: { events: Parameters<typeof samplesOf>[0] }) {
  // Empty on the server, which doesn't know the device's time zone.
  const today = useToday();
  const samples = samplesOf(events);
  if (samples.length === 0 || !today) return null;
  return samples.map(({ name, weights }, i) => {
    const [first, last] = [weights[0], weights[weights.length - 1]];
    return (
      <div key={i}>
        <dt className="font-medium">{name ? `Sample "${name}"` : "Sample"}</dt>
        <dd className="flex flex-col gap-1 text-sm">
          {last.lost !== undefined && (
            <span>
              {last.lost < 0
                ? `${-last.lost}% heavier than on ${formatDay(first.occurredAt)}`
                : `Lost ${last.lost}% of its weight since ${formatDay(first.occurredAt)}`}
              {first.isEstimated && <EstimatedTag />}
            </span>
          )}
          <ul className="text-zinc-600 dark:text-zinc-400">
            {weights.toReversed().map((w, j) => (
              <li key={j}>
                {formatDay(w.occurredAt)}
                {w.isEstimated && <EstimatedTag />}: {formatGrams(w.grams)}
                {w.lost !== undefined && w.lost > 0 && `, ${w.lost}% lost`}
              </li>
            ))}
          </ul>
        </dd>
      </div>
    );
  });
}

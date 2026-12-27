"use client";

import { SMOKE_NAMES } from "@/db/smoke-review";
import { EstimatedTag } from "../estimated-tag";
import { formatDay } from "../format-day";
import { AddSmokeReview } from "../log-event-form";
import { reviewTable } from "../smoke";
import { REVIEWERS_LIST } from "../smoke-inputs";
import { deviceTimeZone, useToday } from "../use-today";

/**
 * A batch's smoke reviews next to each other (T29), so one from later in the cure can be compared with
 * the first. `reviewers` are the names used before, on any batch.
 */
export function SmokeReviews({ batchId, events, reviewers }: {
  batchId: string;
  events: Parameters<typeof reviewTable>[0];
  reviewers: string[];
}) {
  // Empty on the server, which doesn't know the device's time zone.
  const today = useToday();
  const { columns, rows } = reviewTable(events, today ? deviceTimeZone() : "UTC");
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Smoke reviews</h2>
      {columns.length === 0 && <p className="text-sm text-zinc-500">Not reviewed yet.</p>}
      {columns.length > 0 && today && (
        // Focusable, so it can be scrolled with a keyboard too.
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Smoke reviews side by side">
          <table className="border-collapse text-left align-top text-sm">
            <thead>
              <tr>
                <td />
                {columns.map((c) => (
                  <th key={c.id} scope="col" className="min-w-28 pr-4 pb-2 align-top font-medium">
                    {formatDay(c.occurredAt)}
                    {c.isEstimated && <EstimatedTag />}
                    {c.sinceDry && (
                      <span className="block font-normal whitespace-nowrap text-zinc-500">
                        {c.sinceDry.days} {c.sinceDry.days === 1 ? "day" : "days"} after dry
                        {c.sinceDry.isEstimated && !c.isEstimated && <EstimatedTag />}
                      </span>
                    )}
                    {c.reviewer && <span className="block font-normal text-zinc-500">{c.reviewer}</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {rows.map((a) => (
                <tr key={a}>
                  <th scope="row" className="min-w-28 py-2 pr-4 font-normal">
                    {SMOKE_NAMES[a]}
                  </th>
                  {columns.map((c) => (
                    <td key={c.id} className="py-2 pr-4">
                      {c.review[a] ?? <span className="text-zinc-500">–</span>}
                    </td>
                  ))}
                </tr>
              ))}
              {columns.some((c) => c.detail) && (
                <tr>
                  <th scope="row" className="py-2 pr-4 font-normal">
                    Tastes like
                  </th>
                  {columns.map((c) => (
                    <td key={c.id} className="py-2 pr-4 wrap-anywhere">
                      {c.detail ?? <span className="text-zinc-500">–</span>}
                    </td>
                  ))}
                </tr>
              )}
              {columns.some((c) => c.notes) && (
                <tr>
                  <th scope="row" className="py-2 pr-4 align-top font-normal">
                    Notes
                  </th>
                  {columns.map((c) => (
                    <td key={c.id} className="max-w-52 py-2 pr-4 align-top whitespace-pre-line wrap-anywhere">
                      {c.notes ?? <span className="text-zinc-500">–</span>}
                    </td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <datalist id={REVIEWERS_LIST}>
        {reviewers.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <AddSmokeReview batchId={batchId} />
    </section>
  );
}

"use client";

import { EstimatedTag } from "../estimated-tag";
import { formatDay } from "../format-day";
import { dryHints } from "../smoke";
import { deviceTimeZone, useToday } from "../use-today";

/** What a smoke review says about how the batch dried (T313), next to its dry. */
export function DryHints({ events }: { events: Parameters<typeof dryHints>[0] }) {
  // Empty on the server, which doesn't know the device's time zone.
  if (!useToday()) return null;
  const hints = dryHints(events, deviceTimeZone());
  if (hints.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {hints.map(({ key, fact, why, at, isEstimated, sinceDry }) => (
        <li key={key}>
          <span className="font-medium">{fact}</span> in the smoke review of {formatDay(at)}
          {isEstimated && <EstimatedTag />}
          {sinceDry && `, ${sinceDry.days} ${sinceDry.days === 1 ? "day" : "days"} after dry`}
          {sinceDry?.isEstimated && !isEstimated && <EstimatedTag />}.{why && ` ${why}`}
        </li>
      ))}
    </ul>
  );
}

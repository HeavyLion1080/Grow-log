"use client";

import { daysBetween } from "../batches/day-counter";
import { EstimatedTag } from "../batches/estimated-tag";
import { dayIn } from "../batches/event-time";
import { formatDay } from "../batches/format-day";
import { deviceTimeZone, useToday } from "../batches/use-today";

/** A day and how long ago it was, e.g. "Pollinated on Dec 3, 2026, 25 days ago". The day follows the device, so it fills in there. */
export function Since({ what, at, isEstimated = false }: { what: string; at: Date; isEstimated?: boolean }) {
  const today = useToday();
  if (!today) return <span>{what}</span>;
  const days = daysBetween(dayIn(deviceTimeZone(), at), today);
  return (
    <span>
      {what} on {formatDay(at)}, {days === 0 ? "today" : `${days} ${days === 1 ? "day" : "days"} ago`}
      {isEstimated && <EstimatedTag />}
    </span>
  );
}

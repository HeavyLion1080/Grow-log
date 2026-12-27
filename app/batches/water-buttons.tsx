"use client";

import { agoText } from "../reservoirs/fills";
import { dayIn } from "./event-time";
import { EstimatedTag } from "./estimated-tag";
import { formatCalendarDay } from "./format-day";
import { useSeveralStart } from "./several-start";
import { deviceTimeZone, useToday } from "./use-today";

/** Opens Log watering (T117) or Log training (T293) on the Batches page with these batches ticked. */
export function StartButton({ kind = "water", batchIds, children, className }: { kind?: "water" | "see"; batchIds: string[]; children: string; className?: string }) {
  const open = useSeveralStart();
  return (
    <button
      type="button"
      onClick={() => open({ kind, batchIds })}
      className={className ?? "self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"}
    >
      {children}
    </button>
  );
}

type Watered = { occurredAt: Date; isEstimated: boolean; title: string };

/** "Watered 2 days ago", or with `isFull` the day and what it got too. */
export function LastWatered({ watered, isFull }: { watered?: Watered; isFull?: boolean }) {
  // Days follow the device, which the server doesn't know.
  const today = useToday();
  if (!watered || !today) return null;
  const day = dayIn(deviceTimeZone(), watered.occurredAt);
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-zinc-600 dark:text-zinc-400">
      {isFull ? `By hand ${formatCalendarDay(day)} (${agoText(day, today)}): ${watered.title}` : `Watered by hand ${agoText(day, today)}`}
      {watered.isEstimated && <EstimatedTag />}
    </p>
  );
}

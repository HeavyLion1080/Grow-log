"use client";

import { EstimatedTag } from "../estimated-tag";
import { formatDay } from "../format-day";
import { FLIP_HEIGHT_DAYS, formatHeight, stretch, type Measured } from "../growth";
import { deviceTimeZone, useToday } from "../use-today";

type Events = Parameters<typeof stretch>[0];

/** The batch's latest height and how much it stretched (T25). Nothing if no height was logged. */
export function Heights({ events, isAutoflower }: { events: Events; isAutoflower: boolean }) {
  // Empty on the server, which doesn't know the device's time zone.
  const today = useToday();
  const latest = events.findLast((e) => e.type === "height");
  if (!latest || latest.heightCm === null) return null;

  const stretched = today ? stretch(events, deviceTimeZone()) : undefined;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Height</h2>
      {!today ? (
        <p className="text-zinc-500">Working it out…</p>
      ) : (
        <dl className="flex flex-col gap-3">
          <div>
            <dt className="text-sm font-medium">Latest height</dt>
            <dd>
              {formatHeight(latest.heightCm)}
              <span className="block text-sm text-zinc-500">
                {formatDay(latest.occurredAt)}
                {latest.isEstimated && <EstimatedTag />}
              </span>
            </dd>
          </div>
          {stretched && (
            <div>
              <dt className="text-sm font-medium">Stretch ratio</dt>
              <dd>
                <StretchText {...stretched} start={isAutoflower ? "the start of flowering" : "the flip"} />
              </dd>
            </div>
          )}
        </dl>
      )}
    </section>
  );
}

function StretchText({
  from,
  to,
  ratio,
  isEstimated,
  isSoFar,
  start,
}: NonNullable<ReturnType<typeof stretch>> & { start: string }) {
  if (!from) {
    return (
      <span className="text-sm text-zinc-500">
        No height logged within {FLIP_HEIGHT_DAYS} days of {start}, so there&apos;s nothing to compare with.
      </span>
    );
  }
  if (!to || ratio === undefined) {
    return (
      <span className="text-sm text-zinc-500">
        {measuredText(from)}.{" "}
        {isSoFar ? "Log another height when the stretch is over." : "No later height was logged."}
      </span>
    );
  }
  return (
    <>
      {ratio.toFixed(2)}x{isSoFar && " so far"}
      {isEstimated && <EstimatedTag />}
      <span className="block text-sm text-zinc-500">
        {measuredText(from)}, to {measuredText(to)}, the tallest since
      </span>
    </>
  );
}

/** "20 in on Dec 1, 2026 (flower day 1)", or "(2 days before flower)". */
function measuredText({ cm, occurredAt, flowerDay }: Measured): string {
  const before = 1 - flowerDay;
  const when = before > 0 ? `${before} ${before === 1 ? "day" : "days"} before flower` : `flower day ${flowerDay}`;
  return `${formatHeight(cm)} on ${formatDay(occurredAt)} (${when})`;
}

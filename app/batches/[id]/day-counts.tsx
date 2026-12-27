"use client";

import type { ReactNode } from "react";
import type { Stage } from "../batch-status";
import { stageDayLabel } from "../day-counter";
import { EstimatedTag } from "../estimated-tag";
import { countedFrom } from "../guess-preview";
import { formatDay } from "../format-day";
import { daysToSprout, pistilDays, type PopSprouts } from "../growth";
import { rooting, stageLengths, totalDays, type Rooting } from "../stage-lengths";
import { deviceTimeZone, useToday } from "../use-today";

type Events = Parameters<typeof stageLengths>[0];

const daysText = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** "Clone", "Clone and veg" or "Clone, veg and flower". */
export function joinStages([first, ...rest]: Stage[]): string {
  if (rest.length === 0) return first;
  const names = [first, ...rest.map((s) => s.toLowerCase())];
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** Says which date is missing when a stage was never logged. */
function notLogged(stage: Stage, isAutoflower: boolean): string {
  if (stage === "Veg") return "Veg date not logged.";
  if (stage === "Drying") return "Harvest date not logged.";
  return isAutoflower ? "Start of flowering not logged." : "Flip date not logged.";
}

function rootingText({ status, days }: Rooting): string {
  if (status === "not yet") return "Not rooted yet";
  if (status === "not rooted") return "Not rooted";
  if (status === "not logged") return "Rooted date not logged";
  return days === undefined ? "Unknown" : daysText(days);
}

/**
 * Every day count of a batch: each stage it has been in, days to root, and the total. `events` are
 * the ones that count, with the history from before a split, oldest first.
 */
export function DayCounts({
  events,
  isAutoflower,
  popSprouts,
}: {
  events: Events;
  isAutoflower: boolean;
  /** How many seeds of its pop came up, once one has a sprout date (T50). */
  popSprouts?: PopSprouts;
}) {
  // Empty on the server, which doesn't know the device's day or time zone.
  const today = useToday();
  if (!today) return <p className="text-zinc-500">Counting days…</p>;

  const clock = { today, timeZone: deviceTimeZone() };
  const total = totalDays(events, clock);
  const roots = rooting(events, clock.timeZone);
  const lengths = stageLengths(events, clock);
  const sprouting = daysToSprout(events, clock.timeZone);
  // An autoflower's are its start of flowering. A strain marked as one later can still have some.
  const pistils = isAutoflower ? [] : pistilDays(events, clock.timeZone);
  const hasNoHarvest = lengths.some(({ stages }) => stages.slice(1).includes("Drying"));

  return (
    <dl className="flex flex-col gap-3">
      {lengths.map(({ stages, start, endedAt, days, isEstimated }, i) => {
        const [stage, ...skipped] = stages;
        const from = countedFrom(start.type);
        const value = endedAt ? days !== undefined && daysText(days) : days && stageDayLabel(stage, days);
        return (
          <Row
            key={i}
            name={joinStages(stages)}
            value={value || "Unknown"}
            isEstimated={days !== undefined && isEstimated}
          >
            <Period
              startedAt={days === undefined ? undefined : start.occurredAt}
              endedAt={endedAt}
              isEndEstimated={isEstimated}
            />
            {from && `, ${from}`}
            {skipped.length > 0 && `. ${skipped.map((s) => notLogged(s, isAutoflower)).join(" ")}`}
          </Row>
        );
      })}

      {roots && (
        <Row
          name="Days to root"
          value={rootingText(roots)}
          isEstimated={roots.days !== undefined && roots.isEstimated}
        />
      )}

      {sprouting && (
        <Row
          name="Days to sprout"
          value={sprouting.days === undefined ? "Unknown" : daysText(sprouting.days)}
          isEstimated={sprouting.days !== undefined && sprouting.isEstimated}
        />
      )}

      {popSprouts && (
        <Row
          name="Seeds of this pop"
          value={`${popSprouts.up} of ${popSprouts.total} came up`}
          isEstimated={false}
        >
          {[
            popSprouts.lost > 0 && `${popSprouts.lost} lost with no sprout date`,
            popSprouts.unlogged > 0 && `${popSprouts.unlogged} with no sprout date`,
          ]
            .filter(Boolean)
            .join(", ")}
        </Row>
      )}

      {pistils.map(({ occurredAt, flippedAt, days, isEstimated }) => (
        <Row
          key={occurredAt.getTime()}
          name="Flip to first pistils"
          value={days === undefined ? "Unknown" : daysText(days)}
          isEstimated={days !== undefined && isEstimated}
        >
          {flippedAt
            ? `${formatDay(flippedAt)} to ${formatDay(occurredAt)}`
            : `First pistils on ${formatDay(occurredAt)}, but it wasn't in flower from a flip that day. Check the dates.`}
        </Row>
      ))}

      {total && (
        <Row
          name={`Total since ${total.start.type}`}
          value={
            total.days === undefined
              ? "Unknown"
              : total.endedAt
                ? daysText(total.days)
                : `Day ${total.days}`
          }
          isEstimated={total.days !== undefined && total.isEstimated}
        >
          <Period
            startedAt={total.days === undefined ? undefined : total.start.occurredAt}
            endedAt={total.endedAt}
            isEndEstimated={total.isEstimated}
          />
          {hasNoHarvest && ". Harvest date not logged, so this includes drying."}
        </Row>
      )}
    </dl>
  );
}

/** The dates a count runs between. `startedAt` is left out if the start date isn't known. */
function Period({
  startedAt,
  endedAt,
  isEndEstimated,
}: {
  startedAt?: Date;
  endedAt?: Date;
  isEndEstimated: boolean;
}) {
  // With a start, the number of days already has the tag.
  if (startedAt) return `${formatDay(startedAt)} to ${endedAt ? formatDay(endedAt) : "now"}`;
  if (!endedAt) return "Start date unknown";
  return (
    <>
      Start date unknown, ended {formatDay(endedAt)}
      {isEndEstimated && <EstimatedTag />}
    </>
  );
}

function Row({
  name,
  value,
  isEstimated,
  children,
}: {
  name: string;
  value: string;
  isEstimated: boolean;
  children?: ReactNode;
}) {
  return (
    <div>
      <dt className="text-sm font-medium">{name}</dt>
      <dd>
        {value}
        {isEstimated && <EstimatedTag />}
        {children && <span className="block text-sm text-zinc-500">{children}</span>}
      </dd>
    </div>
  );
}

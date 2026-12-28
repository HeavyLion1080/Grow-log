"use client";

import { useState } from "react";
import { dayIn } from "../batches/event-time";
import { formatDayTime } from "../batches/format-day";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { firstDayOf, ticksFor, type RangeName } from "../rooms/climate-chart";
import { noReadings, RangeLinks } from "../rooms/range-links";
import { midnight, Plot, TimeGraphs } from "../rooms/time-graph";
import type { Fill } from "./fills";
import { WaterList } from "./reservoir-forms";
import { waterText, type WaterReading } from "./reservoirs";
import { fillWords, onGraph, waterFrom, waterLines, waterValues } from "./water-chart";

/** How many readings are listed before the grower asks for all of them. */
const LISTED = 60;

/** The graph and the list of readings, both over the days picked in the page's link (T291). */
export function WaterHistory({ path, readings, fills, range }: { path: string; readings: WaterReading[]; fills: Fill[]; range: RangeName }) {
  // Empty on the server, which doesn't know the device's time zone.
  const today = useToday();
  // For the days it was tapped on, so another range starts short again.
  const [allOf, setAllOf] = useState<RangeName>();
  const firstDay = today ? firstDayOf(range, today) : undefined;
  const shown = today ? waterFrom(readings, firstDay, deviceTimeZone()) : [];
  const listed = allOf === range ? shown : shown.slice(0, LISTED);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Over time</h2>
      <RangeLinks path={path} range={range} />
      {!today ? (
        <p className="text-zinc-500">Loading readings…</p>
      ) : shown.length === 0 ? (
        <p className="text-zinc-500">{noReadings(range)}</p>
      ) : (
        <>
          <WaterGraph readings={shown} fills={fills} firstDay={firstDay} today={today} />
          <WaterList readings={listed} ofFills={fills.flatMap((f) => f.water?.readingId ?? [])} />
          {shown.length > listed.length && (
            <button
              type="button"
              onClick={() => setAllOf(range)}
              className="self-start rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700"
            >
              Show all {shown.length} readings
            </button>
          )}
        </>
      )}
    </section>
  );
}

/** EC and pH over time, with each fill marked (T280). Nothing until there are readings on two days. */
function WaterGraph({ readings, fills, firstDay, today }: { readings: WaterReading[]; fills: Fill[]; firstDay?: string; today: string }) {
  const shown = onGraph(readings);
  if (new Set(shown.map((r) => dayIn(deviceTimeZone(), r.takenAt))).size < 2) return null;
  const times = [...new Set(shown.map((r) => +r.takenAt))].sort((a, b) => a - b);
  return (
    <>
      <TimeGraphs
        times={times}
        firstDay={firstDay}
        today={today}
        describe={(at) =>
          shown
            .filter((r) => +r.takenAt === at)
            .map((r, i) => (
              <span key={r.id} className="block">
                {i === 0 && <span className="font-medium">{formatDayTime(r.takenAt)}: </span>}
                {[waterText(r), fillWords(r, fills, deviceTimeZone())].filter(Boolean).join(", ")}
              </span>
            ))
        }
      >
        {(frame) => {
          const marks = fills.filter((f) => +f.filledAt >= frame.span.from).map((f) => ({ at: +f.filledAt, isShort: f.kind === "top_up" }));
          return (["ec", "ph"] as const).map((measure) => {
            const lines = waterLines(shown, fills, measure);
            if (lines.length === 0) return null;
            const ticks = ticksFor(waterValues(lines, measure));
            const name = { ec: "EC", ph: "pH" }[measure];
            const newFills = marks.filter((m) => !m.isShort).length;
            return (
              <Plot
                key={measure}
                name={name}
                note={measure === "ec" ? " · mS/cm" : undefined}
                label={`${name} from ${ticks[0]} to ${ticks.at(-1)}, with ${newFills} new ${newFills === 1 ? "fill" : "fills"} and ${marks.length - newFills} ${marks.length - newFills === 1 ? "top-up" : "top-ups"}`}
                series={{ lines, bars: [] }}
                ticks={ticks}
                marks={marks}
                frame={frame}
              />
            );
          });
        }}
      </TimeGraphs>
      {fills.some((f) => +f.filledAt >= (firstDay ? midnight(firstDay) : times[0] - 43_200_000)) && (
        <p className="text-xs text-zinc-500">A dashed line is a new fill, a short one at the bottom is a top-up.</p>
      )}
    </>
  );
}

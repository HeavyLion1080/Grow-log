"use client";

import { dayIn } from "../batches/event-time";
import { formatDayTime } from "../batches/format-day";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { ticksFor } from "../rooms/climate-chart";
import { Plot, TimeGraphs } from "../rooms/time-graph";
import type { Fill } from "./fills";
import { waterText, type WaterReading } from "./reservoirs";
import { fillWords, onGraph, waterLines, waterValues } from "./water-chart";

/** EC and pH over time, with each fill marked (T280). Nothing until there are readings on two days. */
export function WaterGraph({ readings, fills }: { readings: WaterReading[]; fills: Fill[] }) {
  // Empty on the server, which doesn't know the device's time zone.
  const today = useToday();
  const shown = onGraph(readings);
  if (!today || new Set(shown.map((r) => dayIn(deviceTimeZone(), r.takenAt))).size < 2) return null;
  const times = [...new Set(shown.map((r) => +r.takenAt))].sort((a, b) => a - b);
  return (
    <>
      <TimeGraphs
        times={times}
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
      {fills.some((f) => +f.filledAt >= times[0] - 43_200_000) && (
        <p className="text-xs text-zinc-500">A dashed line is a new fill, a short one at the bottom is a top-up.</p>
      )}
    </>
  );
}

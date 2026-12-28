"use client";

import { formatCalendarDay, formatDayTime } from "../batches/format-day";
import { deviceTimeZone } from "../batches/use-today";
import { bandsOf, seriesOf, ticksFor, valuesOf } from "./climate-chart";
import { ReadingParts } from "./reading-parts";
import { measureText, readingDay, type RoomReading } from "./readings";
import { limitsOf, limitsText, MEASURE_NAMES, measuresFor, partsOf, targetAt, targetOn, wholeDay, type Target } from "./targets";
import { midnight, Plot, TimeGraphs } from "./time-graph";

/** A day's low and high go in the middle of their day, a second off so they never meet a noon reading. */
const atOf = (r: RoomReading) =>
  r.kind === "spot" ? r.takenAt.getTime() : new Date(`${r.takenAt.toISOString().slice(0, 10)}T12:00:01`).getTime();

/**
 * Temp, humidity and VPD (and dew point for drying) over time, one graph each since their numbers
 * don't share a scale (T188). The list under it has all of them too.
 */
export function ClimateGraph({
  readings,
  targets,
  isDrying,
  firstDay,
  today,
}: {
  readings: RoomReading[];
  targets: Target[];
  isDrying: boolean;
  firstDay?: string;
  today: string;
}) {
  const measures = measuresFor(isDrying, targets);
  const bands24 = targets.map(wholeDay);
  const current = targetOn(targets, readings[0].roomId, today);
  return (
    <TimeGraphs
      times={[...new Set(readings.map(atOf))].sort((a, b) => a - b)}
      firstDay={firstDay}
      today={today}
      describe={(at) => {
        const shown = readings.filter((r) => atOf(r) === at);
        const day = readingDay(shown[0], deviceTimeZone());
        return (
          <>
            <span className="font-medium">
              {shown[0].kind === "spot" ? formatDayTime(shown[0].takenAt) : `${formatCalendarDay(day)}, low and high`}
            </span>
            {": "}
            <ReadingParts parts={partsOf(shown.map((reading) => ({ reading, target: targetAt(targets, reading, deviceTimeZone()) })), measures)} />
          </>
        );
      }}
    >
      {(frame) =>
        measures.map((measure) => {
          const series = seriesOf(readings, measure, atOf);
          // VPD and dew point need a reading with both temp and humidity.
          if (series.lines.length + series.bars.length === 0) return null;
          const bands = bandsOf(bands24, measure, frame.span, midnight);
          const ticks = ticksFor(valuesOf(series, bands));
          const targetNow = limitsText(measure, limitsOf(current && wholeDay(current), measure));
          return (
            <Plot
              key={measure}
              name={MEASURE_NAMES[measure]}
              note={targetNow && ` · target ${targetNow}`}
              label={`${MEASURE_NAMES[measure]} from ${measureText(measure, ticks[0])} to ${measureText(measure, ticks.at(-1)!)}`}
              series={series}
              bands={bands}
              ticks={ticks}
              frame={frame}
            />
          );
        })
      }
    </TimeGraphs>
  );
}

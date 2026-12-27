"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { formatCalendarDay, formatDay, formatDayTime } from "../batches/format-day";
import { deviceTimeZone } from "../batches/use-today";
import { bandsOf, seriesOf, ticksFor, valuesOf } from "./climate-chart";
import { ReadingParts } from "./reading-parts";
import { measureText, readingDay, type Measure, type RoomReading } from "./readings";
import { limitsOf, limitsText, MEASURE_NAMES, measuresFor, partsOf, targetOn, type Target } from "./targets";

const HEIGHT = 112;
const LEFT = 36;
const RIGHT = 8;
const PAD = 8;

const midnight = (day: string) => new Date(`${day}T00:00`).getTime();
/** A day's low and high go in the middle of their day, a second off so they never meet a noon reading. */
const atOf = (r: RoomReading) =>
  r.kind === "spot" ? r.takenAt.getTime() : new Date(`${r.takenAt.toISOString().slice(0, 10)}T12:00:01`).getTime();

/**
 * Temp, humidity and VPD (and dew point for drying) over time, one graph each since their numbers
 * don't share a scale, with the same days under each other (T188). Tap or drag for a reading's
 * numbers. The list under it has all of them too.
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
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(342);
  const [picked, setPicked] = useState<number>();
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(200, entry.contentRect.width)));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const times = [...new Set(readings.map(atOf))].sort((a, b) => a - b);
  const day = 86_400_000;
  const to = midnight(today) + day;
  const from = firstDay ? midnight(firstDay) : Math.min(midnight(today), times[0] - day / 2);
  const x = (at: number) => LEFT + ((at - from) / (to - from)) * (width - LEFT - RIGHT);
  const isShown = picked !== undefined && times.includes(picked);

  const pick = (e: PointerEvent) => {
    const at = from + ((e.clientX - box.current!.getBoundingClientRect().left - LEFT) / (width - LEFT - RIGHT)) * (to - from);
    setPicked(times.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a)));
  };
  const shown = readings.filter((r) => atOf(r) === picked);
  const shownDay = shown[0] && readingDay(shown[0], deviceTimeZone());
  const target = shownDay && targetOn(targets, shown[0].roomId, shownDay);
  const measures = measuresFor(isDrying, targets);

  return (
    <div className="flex flex-col gap-2">
      {/* Always there, so the graphs don't move when a reading is picked. */}
      <p role="status" className="min-h-10 text-sm">
        {isShown ? (
          <>
            <span className="font-medium">
              {shown[0].kind === "spot" ? formatDayTime(shown[0].takenAt) : `${formatCalendarDay(shownDay)}, low and high`}
            </span>
            {": "}
            <ReadingParts parts={partsOf(shown.map((reading) => ({ reading, target: target || undefined })), measures)} />
          </>
        ) : (
          <span className="text-zinc-500">Tap the graph to see a reading.</span>
        )}
      </p>
      <div
        ref={box}
        tabIndex={0}
        role="group"
        aria-label="Graphs. Use the left and right arrow keys to go through the readings."
        onPointerDown={pick}
        onPointerMove={pick}
        onKeyDown={(e) => {
          const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
          if (!step) return;
          e.preventDefault();
          const i = isShown ? times.indexOf(picked) + step : times.length - 1;
          setPicked(times[Math.min(times.length - 1, Math.max(0, i))]);
        }}
        // Up and down still scrolls the page on a phone.
        className="flex touch-pan-y outline-offset-4 flex-col gap-4 select-none"
      >
        {measures.map((measure) => (
          <Plot
            key={measure}
            measure={measure}
            readings={readings}
            targets={targets}
            width={width}
            span={{ from, to }}
            x={x}
            picked={isShown ? picked : undefined}
            current={targetOn(targets, readings[0].roomId, today)}
          />
        ))}
      </div>
      <p className="flex justify-between pl-9 text-xs text-zinc-500">
        <span>{formatDay(new Date(from))}</span>
        <span>{formatCalendarDay(today)}</span>
      </p>
    </div>
  );
}

function Plot({
  measure,
  readings,
  targets,
  width,
  span,
  x,
  picked,
  current,
}: {
  measure: Measure;
  readings: RoomReading[];
  targets: Target[];
  width: number;
  span: { from: number; to: number };
  x: (at: number) => number;
  picked?: number;
  current?: Target;
}) {
  const series = seriesOf(readings, measure, atOf);
  // VPD and dew point need a reading with both temp and humidity.
  if (series.lines.length + series.bars.length === 0) return null;
  const bands = bandsOf(targets, measure, span, midnight);
  const ticks = ticksFor(valuesOf(series, bands));
  const [bottom, top] = [ticks[0], ticks.at(-1)!];
  const y = (value: number) => PAD + (1 - (value - bottom) / (top - bottom)) * (HEIGHT - 2 * PAD);
  const targetNow = limitsText(measure, limitsOf(current, measure));

  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="text-sm">
        <span className="font-medium">{MEASURE_NAMES[measure]}</span>
        {targetNow && <span className="text-zinc-500"> · target {targetNow}</span>}
      </figcaption>
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={`${MEASURE_NAMES[measure]} from ${measureText(measure, bottom)} to ${measureText(measure, top)}`}
        className="block max-w-full"
      >
        {bands.map((b) => (
          <g key={b.from}>
            <rect
              x={x(b.from)}
              width={x(b.to) - x(b.from)}
              y={y(b.high ?? top)}
              height={y(b.low ?? bottom) - y(b.high ?? top)}
              className="fill-zinc-100 dark:fill-zinc-900"
            />
            {[b.low, b.high].map(
              (v, i) =>
                v !== undefined && (
                  <line
                    key={i}
                    x1={x(b.from)}
                    x2={x(b.to)}
                    y1={y(v)}
                    y2={y(v)}
                    strokeWidth={1.5}
                    strokeDasharray="6 4"
                    className="stroke-zinc-500 dark:stroke-zinc-400"
                  />
                ),
            )}
          </g>
        ))}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={LEFT} x2={width - RIGHT} y1={y(t)} y2={y(t)} className="stroke-zinc-200 dark:stroke-zinc-800" />
            <text x={LEFT - 6} y={y(t) + 4} textAnchor="end" className="fill-zinc-500 text-[11px] tabular-nums dark:fill-zinc-400">
              {t}
            </text>
          </g>
        ))}
        {picked !== undefined && (
          <line x1={x(picked)} x2={x(picked)} y1={PAD} y2={HEIGHT - PAD} className="stroke-zinc-400 dark:stroke-zinc-500" />
        )}
        <g className="fill-[#257de0] stroke-[#257de0] dark:fill-[#338ced] dark:stroke-[#338ced]">
          {series.bars.map((b) => (
            <line key={b.at} x1={x(b.at)} x2={x(b.at)} y1={y(b.low) + 1} y2={y(b.high) - 1} strokeWidth={4} strokeLinecap="round" opacity={0.5} />
          ))}
          {series.lines.map((line) => (
            <polyline
              key={line[0].at}
              points={line.map((p) => `${x(p.at)},${y(p.value)}`).join(" ")}
              fill="none"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {/* Dots only while they don't run into each other. */}
          {series.lines.flatMap((line) =>
            line.length === 1 || line.length < 40 || line.some((p) => p.at === picked)
              ? line
                  .filter((p) => line.length < 40 || p.at === picked)
                  .map((p) => (
                    <circle
                      key={p.at}
                      cx={x(p.at)}
                      cy={y(p.value)}
                      r={p.at === picked ? 5 : 4}
                      strokeWidth={2}
                      className="stroke-background"
                    />
                  ))
              : [],
          )}
        </g>
      </svg>
    </figure>
  );
}

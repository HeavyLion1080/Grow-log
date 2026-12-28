"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { formatCalendarDay, formatDay } from "../batches/format-day";
import type { Band, Point, Series } from "./climate-chart";

// The parts of a graph over time, for a room (T188) and a reservoir (T280).

const HEIGHT = 112;
const LEFT = 36;
const RIGHT = 8;
const PAD = 8;
const DAY_MS = 86_400_000;

export const midnight = (day: string) => new Date(`${day}T00:00`).getTime();

/** Where a moment is on the graphs, for all the plots in one TimeGraphs. */
export type Frame = { width: number; span: { from: number; to: number }; x: (at: number) => number; picked?: number };

/**
 * Graphs under each other with the same days. Tap or drag, or use the arrow keys, for one moment's
 * numbers, which `describe` writes above them. Any list of the same readings goes under it.
 */
export function TimeGraphs({
  times,
  firstDay,
  today,
  describe,
  children,
}: {
  /** Every moment that can be picked, oldest first. */
  times: number[];
  /** Half a day before the first moment if it's left out. */
  firstDay?: string;
  today: string;
  describe: (at: number) => ReactNode;
  children: (frame: Frame) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(342);
  const [picked, setPicked] = useState<number>();
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(200, entry.contentRect.width)));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const to = midnight(today) + DAY_MS;
  const from = firstDay ? midnight(firstDay) : Math.min(midnight(today), times[0] - DAY_MS / 2);
  const x = (at: number) => LEFT + ((at - from) / (to - from)) * (width - LEFT - RIGHT);
  const isShown = picked !== undefined && times.includes(picked);

  const pick = (e: PointerEvent) => {
    const at = from + ((e.clientX - box.current!.getBoundingClientRect().left - LEFT) / (width - LEFT - RIGHT)) * (to - from);
    setPicked(times.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a)));
  };

  return (
    <div className="flex flex-col gap-2">
      {/* Always there, so the graphs don't move when a reading is picked. */}
      <p role="status" className="min-h-10 text-sm">
        {isShown ? describe(picked) : <span className="text-zinc-500">Tap the graph to see a reading.</span>}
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
        {children({ width, span: { from, to }, x, picked: isShown ? picked : undefined })}
      </div>
      <p className="flex justify-between pl-9 text-xs text-zinc-500">
        <span>{formatDay(new Date(from))}</span>
        <span>{formatCalendarDay(today)}</span>
      </p>
    </div>
  );
}

/** One graph. `marks` are moments with a line of their own, e.g. a new fill, behind the numbers. */
export function Plot({
  name,
  note,
  label,
  series,
  second = [],
  bands = [],
  ticks,
  marks = [],
  frame: { width, x, picked },
}: {
  name: string;
  /** After its name, e.g. " · target 60 to 80". */
  note?: string;
  /** The whole graph in words, for a screen reader. */
  label: string;
  series: Series;
  /** A second measure on the same scale, drawn dashed in another color, e.g. the runoff's. */
  second?: Point[][];
  bands?: Band[];
  ticks: number[];
  marks?: { at: number; isShort?: boolean }[];
  frame: Frame;
}) {
  const [bottom, top] = [ticks[0], ticks.at(-1)!];
  const y = (value: number) => PAD + (1 - (value - bottom) / (top - bottom)) * (HEIGHT - 2 * PAD);
  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="text-sm">
        <span className="font-medium">{name}</span>
        {note && <span className="text-zinc-500">{note}</span>}
      </figcaption>
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={label}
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
        {marks.map(({ at, isShort }, i) => (
          <line
            key={i}
            x1={x(at)}
            x2={x(at)}
            y1={isShort ? HEIGHT - 14 : 0}
            y2={HEIGHT}
            strokeWidth={isShort ? 2 : 1.5}
            strokeDasharray={isShort ? undefined : "3 3"}
            className="stroke-zinc-500 dark:stroke-zinc-400"
          />
        ))}
        {picked !== undefined && (
          <line x1={x(picked)} x2={x(picked)} y1={PAD} y2={HEIGHT - PAD} className="stroke-zinc-400 dark:stroke-zinc-500" />
        )}
        <g className="fill-amber-700 stroke-amber-700 dark:fill-amber-500 dark:stroke-amber-500">
          {second.map((line, i) => (
            <polyline key={i} points={line.map((p) => `${x(p.at)},${y(p.value)}`).join(" ")} fill="none" strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" />
          ))}
          {/* Diamonds, so they're told apart without the color. */}
          {second.flat().map((p, i) => (
            <path key={i} d={`M${x(p.at)} ${y(p.value) - 5}l5 5l-5 5l-5 -5z`} strokeWidth={0} />
          ))}
        </g>
        <g className="fill-[#257de0] stroke-[#257de0] dark:fill-[#338ced] dark:stroke-[#338ced]">
          {series.bars.map((b) => (
            <line key={b.at} x1={x(b.at)} x2={x(b.at)} y1={y(b.low) + 1} y2={y(b.high) - 1} strokeWidth={4} strokeLinecap="round" opacity={0.5} />
          ))}
          {/* Two lines can meet at one moment, e.g. a tank before and after a new fill. */}
          {series.lines.map((line, i) => (
            <polyline
              key={i}
              points={line.map((p) => `${x(p.at)},${y(p.value)}`).join(" ")}
              fill="none"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {/* Dots only while they don't run into each other. */}
          {series.lines.flatMap((line, i) =>
            line.length === 1 || line.length < 40 || line.some((p) => p.at === picked)
              ? line
                  .filter((p) => line.length < 40 || p.at === picked)
                  .map((p, j) => (
                    <circle
                      key={`${i}:${j}`}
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

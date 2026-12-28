"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { dayNumber } from "../batches/day-counter";
import { dayIn } from "../batches/event-time";
import { EstimatedTag } from "../batches/estimated-tag";
import { formatDay } from "../batches/format-day";
import { curedText } from "../batches/smoke";
import { tagClass } from "../batches/tag-class";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { tapLinkClass } from "../tap-size";
import { CornerChart, Dot, SERIES } from "./corner-chart";
import {
  type Chart, CORNER_NAMES, CORNERS, type CornerScore, countedCorners, countsText, minRanked, overall, type Rankable, ranked, scoredCount, type SortBy,
} from "./plant-chart";
import { CornerCountsForm } from "./corner-counts-form";
import type { CornerCounts } from "../../db/corners";
import { SideBySide } from "./profile-table";

export type RankRow = Rankable & {
  /** The pheno. */
  id: string;
  /** Under its name, e.g. its batches. */
  note?: string;
  tags: string[];
  /** What a grower has to see before picking it, e.g. that nothing of it grows any more. */
  warning?: string;
};

const MOST = SERIES.length;

/** When or what a score is from. A frost at week 4 isn't one at week 8. */
function SourceOf({ score }: { score: CornerScore }) {
  // The day follows the device, which the server doesn't know.
  const today = useToday();
  if (score.from) return score.smoked && today ? `${score.from}, ${curedText(score.smoked, deviceTimeZone())}` : score.from;
  if (!score.at || !today) return null;
  const timeZone = deviceTimeZone();
  const day = dayIn(timeZone, score.at);
  return (
    <>
      {score.flower ? `flower day ${dayNumber(score.flower.startedAt, { today: day, timeZone })}` : formatDay(score.at)}
      {(score.isEstimated || score.flower?.isEstimated) && <EstimatedTag />}
    </>
  );
}

/** A plant's corners as text: the chart alone says nothing to a screen reader, or without its color. */
export function CornerNumbers({ chart }: { chart: Chart }) {
  const missing = CORNERS.filter((c) => !chart.scores[c]);
  return (
    <div className="flex flex-col gap-2 text-sm">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {CORNERS.flatMap((c) => {
          const score = chart.scores[c];
          return score
            ? [
                <dt key={c}>
                  {CORNER_NAMES[c]} <span className="font-medium">{score.score}</span>
                </dt>,
                <dd key={`${c} from`} className="text-zinc-600 dark:text-zinc-400">
                  <SourceOf score={score} />
                </dd>,
              ]
            : [];
        })}
      </dl>
      {missing.length > 0 && (
        <p className="text-zinc-600 dark:text-zinc-400">Not scored yet: {missing.map((c) => CORNER_NAMES[c]).join(", ")}.</p>
      )}
      {!chart.scores.yield && chart.yieldText && (
        <p className="text-zinc-600 dark:text-zinc-400">Weighed {chart.yieldText}. Nothing of the same kind to compare it with yet.</p>
      )}
    </div>
  );
}

/** Plants from best to worst, on any corner or all of them (T308), and up to three laid over each other. */
export function RankList({ rows, counts }: { rows: RankRow[]; counts: CornerCounts }) {
  const [by, setBy] = useState<SortBy>("overall");
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const overlay = useRef<HTMLElement>(null);
  const sortBy = useRef<HTMLSelectElement>(null);
  const picked = pickedIds.flatMap((id) => rows.find((r) => r.id === id) ?? []).slice(0, MOST);
  const order = ranked(rows, by);
  const isAnyRanked = order.some((o) => o.place);

  return (
    <div className="flex flex-col gap-6">
      {picked.length > 0 && (
        <section ref={overlay} tabIndex={-1} aria-label="Laid over each other" className="flex scroll-mt-4 flex-col gap-3">
          <CornerChart charts={picked} />
          <SideBySide
            label="Plants side by side"
            heads={picked.map((row, i) => ({
              id: row.id,
              head: (
                <span className="flex items-center gap-2 font-medium">
                  <svg width={28} height={12} aria-hidden className="shrink-0">
                    <line x1={2} y1={6} x2={26} y2={6} className={SERIES[i].line} strokeWidth={2} strokeDasharray={SERIES[i].dash} />
                    <Dot x={14} y={6} r={4} series={SERIES[i]} />
                  </svg>
                  {row.name}
                </span>
              ),
            }))}
            rows={[
              { key: "overall", name: "Overall", cells: picked.map((r) => `${overall(r.chart) ?? "–"} (${scoredCount(r.chart)} of ${countedCorners(counts).length} scored)`) },
              ...CORNERS.map((c) => ({
                key: c,
                name: CORNER_NAMES[c],
                cells: picked.map(({ chart }) => {
                  const score = chart.scores[c];
                  return score ? (
                    <>
                      {score.score}
                      <span className="block text-sm text-zinc-500">
                        <SourceOf score={score} />
                      </span>
                    </>
                  ) : (
                    <span className="text-zinc-500">Not scored</span>
                  );
                }),
              })),
            ]}
          />
          <button
            type="button"
            onClick={() => {
              setPickedIds([]);
              sortBy.current?.focus({ preventScroll: true });
            }}
            className="self-start text-sm underline">
            Close the chart
          </button>
        </section>
      )}

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Sort by</span>
        <select
          ref={sortBy}
          value={by}
          onChange={(e) => setBy(e.target.value as SortBy)}
          className="self-start rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
        >
          <option value="overall">Overall</option>
          {CORNERS.map((c) => (
            <option key={c} value={c}>
              {CORNER_NAMES[c]}
            </option>
          ))}
          <option value="space">Grams a square foot</option>
          <option value="day">Grams for each day in flower</option>
        </select>
      </label>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {by === "overall"
          ? `Overall is the average of what's scored. A plant is ranked once ${minRanked(counts)} of the ${countedCorners(counts).length} are. ${countsText(counts) ?? ""}`.trim()
          : by === "space"
            ? "What it gave for its share of the table it was cut from. Needs the table's size, under Edit on the table."
            : by === "day"
              ? "Grams a plant, divided by its days from flip to harvest. A flip with a guessed date doesn't count."
          : by === "yield"
            ? "Weight per plant against the best one, which is a 10. Only the same kind of weight is compared."
            : by === "trim"
              ? "Leafiness turned round, so 10 is the easiest trim."
              : by === "smoothness" || by === "potency"
                ? "The average of its smoke reviews, whenever they were smoked: how long after the dry is under All numbers. One that isn't scored comes after, and doesn't count as 0."
                : "The last score of each batch. One that isn't scored comes after, and doesn't count as 0."}
        {!isAnyRanked && rows.length > 0 && " Nothing can be ranked on this yet."}
      </p>
      {by === "overall" && rows.length > 0 && <CornerCountsForm key={JSON.stringify(counts)} counts={counts} />}

      <ol className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {order.map(({ row, place }) => {
          const total = overall(row.chart);
          const isPicked = pickedIds.includes(row.id);
          const isRate = by === "space" || by === "day";
          const corner = by === "overall" || isRate ? undefined : row.chart.scores[by];
          const isScored = Object.keys(row.chart.scores).length > 0;
          return (
            <li key={row.id} className="flex flex-col gap-1 py-3">
              <div className="flex gap-3">
                <CornerChart charts={[row]} isSmall />
                <div className="flex min-w-0 flex-col">
                  <span>
                    {place && <span className="font-medium">{place}. </span>}
                    <Link href={`/phenos/${row.id}`} className={`${tapLinkClass} font-medium`}>
                      {row.name}
                    </Link>
                  </span>
                  {row.note && <span className="text-sm text-zinc-600 wrap-anywhere dark:text-zinc-400">{row.note}</span>}
                  {isRate && <span className="text-sm font-medium">{row.chart.rates?.[by]?.text ?? "Not known yet"}</span>}
                  {by !== "overall" && !isRate && (
                    <span className="text-sm font-medium">
                      {CORNER_NAMES[by]}: {corner ? corner.score : "not scored yet"}
                    </span>
                  )}
                  <span className="text-sm">
                    {total === undefined ? (isScored ? "Nothing scored yet that counts" : "Nothing scored yet") : `Overall ${total}, ${scoredCount(row.chart)} of ${countedCorners(counts).length} scored`}
                  </span>
                  {row.chart.yieldText && <span className="text-sm">{row.chart.yieldText}</span>}
                  {row.chart.smells.length > 0 && <span className="text-sm wrap-anywhere">Smells like {row.chart.smells.join(", ")}</span>}
                  {row.tags.length > 0 && (
                    <span className="flex flex-wrap gap-1 pt-1">
                      {row.tags.map((t) => (
                        <span key={t} className={tagClass}>
                          {t}
                        </span>
                      ))}
                    </span>
                  )}
                  {row.warning && <span className="text-sm text-amber-700 dark:text-amber-500">{row.warning}</span>}
                </div>
              </div>
              {isScored && (
                <div className="flex flex-wrap items-start gap-x-6">
                  <details className="min-w-0">
                    <summary className="text-sm" aria-label={`All numbers of ${row.name}`}>All numbers</summary>
                    <CornerNumbers chart={row.chart} />
                  </details>
                  {!row.isMale && (
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        aria-label={`Lay over ${row.name}`}
                        checked={isPicked}
                        disabled={!isPicked && picked.length === MOST}
                        // From what's shown: a plant can be hidden while it's picked, e.g. a candidate.
                        onChange={() => setPickedIds([...picked.map((r) => r.id).filter((id) => id !== row.id), ...(isPicked ? [] : [row.id])])}
                      />
                      Lay over
                    </label>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {picked.length > 0 && (
        <div className="sticky bottom-0 -mx-6 flex flex-wrap items-center gap-3 border-t border-zinc-200 bg-background px-6 py-3 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => {
              overlay.current?.scrollIntoView({ block: "start" });
              overlay.current?.focus({ preventScroll: true });
            }}
            className="min-h-12 rounded bg-zinc-900 px-4 py-2 text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            Show the chart ({picked.length})
          </button>
          <span className="text-sm text-zinc-600 dark:text-zinc-400">{picked.length === MOST ? "Three is the most." : `Pick up to ${MOST}.`}</span>
        </div>
      )}
    </div>
  );
}

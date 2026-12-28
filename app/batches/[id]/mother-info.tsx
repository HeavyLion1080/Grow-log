"use client";

import { useState } from "react";
import { Buttons, useSave } from "@/app/save-form";
import type { EventType } from "@/db/event-types";
import { BatchLink } from "../batch-links";
import { isUnknownStart } from "../day-counter";
import { linkClones } from "../edit-actions";
import { EstimatedTag } from "../estimated-tag";
import { formatDay } from "../format-day";
import { MotherStart } from "../log-event-form";
import { motherDaysAtCut, motherTime } from "../mothers";
import { deviceTimeZone, useToday } from "../use-today";

type Event = { type: EventType; occurredAt: Date; isEstimated: boolean; notes: string | null };
export type Clones = {
  id: string;
  label: string;
  plants: number;
  /** The event that started it. */
  start: Event;
  /** Cut from the batch this one was split from. */
  isBeforeSplit: boolean;
};

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** How long this batch has been a mother and which clones were cut from it (T63). */
export function MotherInfo({
  batchId,
  isMother,
  canLog,
  history,
  clones,
  unlinked,
}: {
  batchId: string;
  isMother: boolean;
  /** Still growing, so the day can be logged. */
  canLog: boolean;
  history: Event[];
  clones: Clones[];
  /** Clones of the same plant that don't say yet what they were cut from (T272). */
  unlinked: Clones[];
}) {
  // Empty on the server, which doesn't know the device's day or time zone.
  const today = useToday();
  if (!isMother && clones.length === 0) return null;
  const clock = { today, timeZone: deviceTimeZone() };
  const time = today && isMother ? motherTime(history, clock) : undefined;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">{isMother ? "Mother" : "Clones cut from it"}</h2>
      {!today ? (
        <p className="text-zinc-500">Working it out…</p>
      ) : (
        <>
          {time && (
            <p>
              {time.until
                ? `Was a mother for ${days(time.days)}`
                : time.days === 0
                  ? "A mother since today"
                  : `A mother for ${days(time.days)}`}
              {time.isEstimated && <EstimatedTag />}
              <span className="block text-sm text-zinc-500">
                {time.until ? "From" : "Since"} {formatDay(time.since)}
                {time.until && ` to ${formatDay(time.until)}`}
              </span>
            </p>
          )}
          {isMother && !time && (
            <div className="flex flex-col items-start gap-1 text-sm">
              <p className="text-zinc-600 dark:text-zinc-400">The day it became a mother isn&apos;t logged.</p>
              {canLog && <MotherStart batchId={batchId} />}
            </div>
          )}
          {isMother && (
            <h3 className="text-sm font-medium">
              {clones.length > 0 ? "Clones cut from it" : "No clones are linked to it yet."}
            </h3>
          )}
          {isMother && clones.length === 0 && (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Pick it under Cut from when you add clones, or with Edit on a batch of clones.
            </p>
          )}
          {clones.length > 0 && (
            <ul className="flex flex-col gap-2 text-sm">
              {clones.map((c) => (
                <li key={c.id}>
                  <BatchLink id={c.id} label={c.label} />
                  <span className="block text-zinc-500">
                    {c.plants} {c.plants === 1 ? "plant" : "plants"} · {cutText(c.start, isMother ? history : [], clock.timeZone)}
                    {!isUnknownStart(c.start) && c.start.isEstimated && <EstimatedTag />}
                    {c.isBeforeSplit && " · before the split"}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {unlinked.length > 0 && <LinkClones motherId={batchId} motherStart={history.at(0)} unlinked={unlinked} />}
        </>
      )}
    </section>
  );
}

/** Says of several batches at once that they were cut from this one (T272). */
function LinkClones({ motherId, motherStart, unlinked }: { motherId: string; motherStart?: Event; unlinked: Clones[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const { error, pending, submit } = useSave(linkClones, () => setIsOpen(false));
  if (!isOpen) {
    return (
      <button type="button" onClick={() => setIsOpen(true)} className="min-h-12 self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700">
        Say which clones came from it
      </button>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("motherId", motherId);
        submit(formData);
      }}
      className="flex flex-col gap-3 text-sm"
    >
      <fieldset className="flex flex-col">
        <legend className="font-medium">Which ones were cut from this plant?</legend>
        <p className="text-zinc-600 dark:text-zinc-400">These are the same pheno, and don&apos;t say yet where they came from.</p>
        {unlinked.map((c) => {
          const isTooEarly = motherStart && !isUnknownStart(motherStart) && !isUnknownStart(c.start) && c.start.occurredAt < motherStart.occurredAt;
          return (
            <label key={c.id} className="flex min-h-11 items-start gap-2 py-3">
              <input type="checkbox" name="batchId" value={c.id} />
              <span className="wrap-anywhere">
                {c.label} · {cutText(c.start, [], deviceTimeZone())}
                {isTooEarly && <span className="block text-amber-700 dark:text-amber-500">That&apos;s before this batch started, so one of the two dates is wrong.</span>}
              </span>
            </label>
          );
        })}
      </fieldset>
      <Buttons error={error} pending={pending} onClose={() => setIsOpen(false)} />
    </form>
  );
}

/** "cut Dec 3, 2026, after 60 days as a mother" */
function cutText(start: Event, motherHistory: Event[], timeZone: string): string {
  if (isUnknownStart(start)) return "cut date unknown";
  const then = motherDaysAtCut(motherHistory, start.occurredAt, timeZone);
  return `cut ${formatDay(start.occurredAt)}${then ? `, after ${then.isEstimated ? "about " : ""}${days(then.days)} as a mother` : ""}`;
}

/** "Cut from Mom A, after 60 days as a mother", on the clones' own page. */
export function CutFrom({ mother, history, start }: { mother: { id: string; label: string }; history: Event[]; start: Event }) {
  const today = useToday();
  const then = today && !isUnknownStart(start) ? motherDaysAtCut(history, start.occurredAt, deviceTimeZone()) : undefined;
  return (
    <p className="text-sm text-zinc-500">
      Cut from <BatchLink {...mother} />
      {then && `, after ${then.isEstimated ? "about " : ""}${days(then.days)} as a mother`}
    </p>
  );
}

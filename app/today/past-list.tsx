"use client";

import Link from "next/link";
import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { checkTurnOnBatches, tickTask, undoChecks, undoTicks } from "../batches/actions";
import { EstimatedTag } from "../batches/estimated-tag";
import { formatCalendarDay, formatDay } from "../batches/format-day";
import { dayIn } from "../batches/event-time";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { countedDays, taskWhen } from "../schedules/task-checks";
import { tapLinkClass } from "../tap-size";
import { checkTurn } from "./actions";
import { onBatchesForm } from "./on-batches";
import { type PastEntry, type PastRow, pastRows, type PastRun } from "./past-tasks";

const STATUS: Record<PastEntry["status"], string> = { done: "Done", skipped: "Skipped", missed: "Missed", late: "Late" };
const buttonClass = "rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";

/** "36 done, 1 skipped, 3 missed" */
function counts(entries: PastEntry[]): string {
  return (["done", "skipped", "late", "missed"] as const)
    .flatMap((status) => {
      const n = entries.filter((e) => e.status === status).length;
      return n > 0 ? [`${n} ${STATUS[status].toLowerCase()}`] : [];
    })
    .join(", ");
}

/** "flower day 21", "flower day 20 to 23" or "day 14 since sown". */
function daysText({ countsFrom, low, high }: NonNullable<PastEntry["days"]>): string {
  const text = countedDays(countsFrom, low, high);
  return text[0].toLowerCase() + text.slice(1);
}

/** Batches that were taken out of the run (T258). What was asked of them until then is still under Past tasks. */
export function LeftRun({ run }: { run: PastRun }) {
  const today = useToday();
  const left = run.batches.filter((b) => b.leftRunAt);
  if (!today || left.length === 0) return null;
  return (
    <details>
      <summary>Left this run ({left.length})</summary>
      <ul className="divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
        {left.map((b) => (
          <li key={b.id} className="py-1">
            <Link href={`/batches/${b.id}`} className={tapLinkClass}>
              {b.name}
            </Link>
            , on {formatDay(b.leftRunAt!)}
          </li>
        ))}
      </ul>
    </details>
  );
}

/**
 * Every task a run's schedules asked for so far, and if it was done, skipped or missed (T241, T244).
 * With `batchId`, only that batch's. A missed day of a repeating task can be ticked late on the run.
 */
export function PastTasks({ run, batchId }: { run: PastRun; batchId?: string }) {
  // Empty on the server, which doesn't know which day it is here.
  const today = useToday();
  if (!today) return null;
  const rows = pastRows(run, { today, timeZone: deviceTimeZone() }, batchId);
  if (rows.length === 0) return null;
  const names = [...new Set(rows.map((r) => r.scheduleName))];
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Past tasks</h2>
      {names.map((name) => (
        <div key={name ?? ""} className="flex flex-col">
          <h3 className="text-sm text-zinc-600 dark:text-zinc-400">
            {name === undefined ? "Ticked on this batch" : `Schedule: ${name}`}
          </h3>
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {rows
              .filter((r) => r.scheduleName === name)
              .map((row) => (
                <TaskRow key={row.taskId} row={row} runId={run.id} isOnBatch={batchId !== undefined} />
              ))}
          </div>
        </div>
      ))}
    </section>
  );
}

function TaskRow({ row, runId, isOnBatch }: { row: PastRow; runId: string; isOnBatch: boolean }) {
  const { entries, kind } = row;
  // On the run, since a turn is one job for all its batches.
  const canFix = kind === "run" && !isOnBatch;
  const list = (some: PastEntry[]) => (
    <ul className="flex flex-col divide-y divide-zinc-200 dark:divide-zinc-800">
      {some.map((entry) => (
        <EntryRow key={entry.key} entry={entry} row={row} runId={runId} isOnBatch={isOnBatch} canFix={canFix} />
      ))}
    </ul>
  );
  const done = entries.filter((e) => e.status === "done");
  // What needs a look first. Dozens of daily checks that were done stay folded.
  const isLong = kind === "run" && done.length > 5;
  return (
    <details>
      <summary className="py-2">
        <span className="font-medium wrap-anywhere">{row.name}</span>
        <span className="block text-sm text-zinc-600 dark:text-zinc-400">{counts(entries)}</span>
        {row.planned && <span className="block text-sm text-zinc-500">{taskWhen(row.planned)}</span>}
      </summary>
      <div className="flex flex-col gap-2 pb-3 pl-4">
        {kind === "batches" && groupsOf(entries).map((g) => <GroupFix key={`${g[0].status} ${g[0].date}`} entries={g} row={row} runId={runId} />)}
        {list(isLong ? entries.filter((e) => e.status !== "done") : entries)}
        {isLong && (
          <details>
            <summary className="text-sm">Done ({done.length})</summary>
            {list(done)}
          </details>
        )}
      </div>
    </details>
  );
}

/** Ticks of one day, to undo together (T242), and misses of one day, to mark done late (T257). */
function groupsOf(entries: PastEntry[]): PastEntry[][] {
  const groups = new Map<string, PastEntry[]>();
  for (const e of entries) {
    if (e.status === "late") continue;
    const key = `${e.status} ${e.date}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  return [...groups.values()];
}

function GroupFix({ entries, row, runId }: { entries: PastEntry[]; row: PastRow; runId: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const { status, date } = entries[0];
  const [day, setDay] = useState(date);
  const [{ error }, save, pending] = useSaveAction(async (_prev: { error?: string }, change: "done" | "skipped" | "undo") => {
    if (change === "undo") return { error: (await undoTicks(entries.map((e) => e.key))).error };
    const formData = new FormData();
    formData.set("runId", runId);
    formData.set("taskId", row.taskId);
    for (const e of entries) formData.append("batchId", e.batches[0].id);
    formData.set("date", day);
    formData.set("timeZone", deviceTimeZone());
    formData.set("late", "on");
    if (change === "skipped") formData.set("skipped", "on");
    return { error: (await tickTask(formData)).error };
  }, {});
  const run = (change: "done" | "skipped" | "undo") => startTransition(() => save(change));
  if (status === "missed" && !row.isOpen) return null;
  const count = entries.length === 1 ? "" : ` on ${entries.length} batches`;
  const what = status === "missed" ? `Mark as done later${count}, missed by ${formatCalendarDay(date)}` : `Undo ${STATUS[status].toLowerCase()}${count}, ${formatCalendarDay(date)}`;
  if (!isOpen) {
    return (
      <button type="button" onClick={() => setIsOpen(true)} className="self-start text-left text-sm underline">
        {what}
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded border border-zinc-300 p-3 text-sm dark:border-zinc-700">
      <p className="font-medium">{what}</p>
      {status !== "missed" && <p className="text-zinc-600 dark:text-zinc-400">A tick from before a split also goes from the other batches of that split.</p>}
      {status === "missed" && (
        <label className="flex flex-col gap-1">
          <span>Day it was done</span>
          <input type="date" required value={day} onChange={(e) => setDay(e.target.value)} className="self-start rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900" />
        </label>
      )}
      {error && !pending && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {status === "missed" ? (
          <>
            <button type="button" disabled={pending || !day} onClick={() => run("done")} className={buttonClass}>Done</button>
            <button type="button" disabled={pending || !day} onClick={() => run("skipped")} className={buttonClass}>Skipped</button>
          </>
        ) : (
          <button type="button" disabled={pending} onClick={() => run("undo")} className={buttonClass}>Yes, undo</button>
        )}
        <button type="button" disabled={pending} onClick={() => setIsOpen(false)} className="px-3">Cancel</button>
      </div>
    </div>
  );
}

function EntryRow({
  entry,
  row,
  runId,
  isOnBatch,
  canFix,
}: {
  entry: PastEntry;
  row: PastRow;
  runId: string;
  isOnBatch: boolean;
  canFix: boolean;
}) {
  const [{ error }, save, pending] = useSaveAction(
    async (_prev: { error?: string }, change: "done" | "skipped" | "undo") => {
      if (change === "undo") return { error: (await undoChecks([entry.checkId!])).error };
      const formData = new FormData();
      formData.set("id", crypto.randomUUID());
      formData.set("runId", runId);
      formData.set("taskId", row.taskId);
      formData.set("day", entry.date);
      formData.set("timeZone", deviceTimeZone());
      if (change === "skipped") formData.set("skipped", "on");
      else {
        // Not on one that's archived, left the run, or came from a split after that day.
        const timeZone = deviceTimeZone();
        const noted = row.onBatches ? entry.batches.filter((b) => b.canNote && !b.leftRunAt && (!b.splitAt || dayIn(timeZone, b.splitAt) <= entry.date)) : [];
        if (noted.length > 0) return { error: (await checkTurnOnBatches(onBatchesForm(formData, noted, entry.date))).error };
      }
      // Ticked meanwhile on another phone: the page shows that one now.
      return { error: (await checkTurn(formData)).error };
    },
    {},
  );
  const run = (change: "done" | "skipped" | "undo") => startTransition(() => save(change));
  const day = formatCalendarDay(entry.date);
  // Only when the schedule said something else back then.
  const wasPlanned = entry.planned && row.planned && taskWhen(entry.planned) !== taskWhen(row.planned);
  const [batch] = entry.batches;
  return (
    <li className="flex flex-col gap-1 py-2 text-sm">
      {row.kind === "batches" && !isOnBatch && (
        <Link href={`/batches/${batch.id}`} className={`${tapLinkClass} self-start`}>
          {batch.name}
        </Link>
      )}
      <p>
        <span className={entry.status === "missed" || entry.status === "late" ? "font-medium text-amber-700 dark:text-amber-500" : "font-medium"}>
          {STATUS[entry.status]}
        </span>{" "}
        {/* A missed one-time task had until that day. */}
        {row.kind === "batches" && (entry.status === "missed" || entry.status === "late") ? `by ${day}` : day}
        {entry.days && ` · ${daysText(entry.days)}`}
        {entry.isEstimated && <EstimatedTag />}
      </p>
      {entry.tickedOn && <p className="text-zinc-500">Ticked {formatCalendarDay(entry.tickedOn)}</p>}
      {wasPlanned && <p className="text-zinc-500">The schedule said: {taskWhen(entry.planned!)}</p>}
      {entry.name !== row.name && <p className="text-zinc-500">Called &quot;{entry.name}&quot; then</p>}
      {entry.status === "late" && (
        <Link href="/today" className={`${tapLinkClass} self-start`}>
          Still open on Today
        </Link>
      )}
      {error && !pending && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}
      {canFix && entry.checkId && (
        <button type="button" aria-label={`Undo ${row.name}, ${day}`} disabled={pending} onClick={() => run("undo")} className="self-start underline">
          Undo
        </button>
      )}
      {canFix && row.isOpen && entry.status === "missed" && (
        <div className="flex gap-3">
          <button type="button" aria-label={`Done: ${row.name}, ${day}`} disabled={pending} onClick={() => run("done")} className={buttonClass}>
            Done
          </button>
          <button type="button" aria-label={`Skip: ${row.name}, ${day}`} disabled={pending} onClick={() => run("skipped")} className={buttonClass}>
            Skip
          </button>
        </div>
      )}
    </li>
  );
}

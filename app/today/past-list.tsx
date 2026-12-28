"use client";

import Link from "next/link";
import { startTransition } from "react";
import { useSaveAction } from "@/app/save-form";
import { EstimatedTag } from "../batches/estimated-tag";
import { formatCalendarDay } from "../batches/format-day";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { taskWhen } from "../schedules/task-checks";
import { tapLinkClass } from "../tap-size";
import { checkTurn, undoChecks } from "./actions";
import { type PastEntry, type PastRow, pastRows, type PastRun } from "./past-tasks";

const STATUS: Record<PastEntry["status"], string> = { done: "Done", skipped: "Skipped", missed: "Missed", late: "Late" };
const FROM = { veg: "veg day", flower: "flower day", sown: "day" } as const;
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
  return `${FROM[countsFrom]} ${low}${high > low ? ` to ${high}` : ""}${countsFrom === "sown" ? " since sown" : ""}`;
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

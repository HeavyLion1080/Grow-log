"use client";

import Link from "next/link";
import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { CHECK_IN_NAMES, CHECK_INS } from "@/db/schedule-types";
import { checkTurnOnBatches, tickTask, undoChecks, undoTicks, type TickTaskState } from "../batches/actions";
import { BatchChecklist, BatchRow, tickedWith } from "../batches/batch-checklist";
import { batchAndPlantCount, batchCount, plantTotal } from "../batches/batch-count";
import type { RoomOption } from "../batches/batch-form";
import { EstimatedTag } from "../batches/estimated-tag";
import { FormBar } from "../batches/form-bar";
import { formatCalendarDay } from "../batches/format-day";
import { MAX_NOTES_LENGTH } from "../batches/limits";
import { tagClass } from "../batches/tag-class";
import { TestDatabaseNote } from "../batches/test-database";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { ChoreList } from "../chores/chore-list";
import { dueChores, type Chore } from "../chores/chores";
import { ProgramList } from "../programs/program-list";
import { dueOn, type LoadedProgram, withNext } from "../programs/programs";
import { countedDays } from "../schedules/task-checks";
import { tapLinkClass } from "../tap-size";
import { checkTurn } from "./actions";
import { onBatchesForm } from "./on-batches";
import { byDue, dueItems, unknownHarvest, unknownSown, type DueItem, type DueRun } from "./due-tasks";
import type { TaskBatch } from "./load-due";

type Item = DueItem<TaskBatch>;
/** What was just saved, so it can be taken back also when it isn't listed any more. */
type Last = { text: string; ids: string[]; kind: Item["kind"] };

const buttonClass = "rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";
const inputClass = "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/** What's late, what's due today by part of the day, what's done, and what's coming up (T18, T19). */
export function TodayList({ runs, programs: loaded, chores, rooms }: { runs: DueRun<TaskBatch>[]; programs: LoadedProgram[]; chores: Chore[]; rooms: RoomOption[] }) {
  // Empty on the server, which doesn't know which day it is here.
  const today = useToday();
  const [last, setLast] = useState<Last>();
  const [undo, undoPending] = useUndo(() => setLast(undefined));
  if (!today) return <p className="text-zinc-500">Loading tasks…</p>;

  const programs = loaded.map((p) => withNext(p, { today, timeZone: deviceTimeZone() }));
  const items = runs.flatMap((run) => dueItems(run, { today, timeZone: deviceTimeZone() })).toSorted(byDue);
  const by = (status: Item["status"]) => items.filter((i) => i.status === status);
  const [late, due, done, upcoming] = [by("overdue"), by("due"), by("done"), by("upcoming")];
  const unknown = runs.reduce((n, r) => n + unknownSown(r), 0);
  const noTime = runs.reduce((n, r) => n + unknownHarvest(r), 0);
  const isChoreDue = dueChores(chores, today).due.length > 0;
  const isTurnDue = programs.some((p) => (dueOn(p, deviceTimeZone()) ?? "9") <= today);
  const cards = (some: Item[]) => (
    <ul className="flex flex-col gap-3">
      {some.map((item) => (
        <TaskCard key={item.key} item={item} today={today} rooms={rooms} onSaved={setLast} />
      ))}
    </ul>
  );

  return (
    <>
      <div className="flex flex-col gap-2">
        <p className="text-zinc-600 dark:text-zinc-400">{formatCalendarDay(today)}</p>
        {late.length + due.length === 0 && !isTurnDue && !isChoreDue && <p>Nothing left to do today.</p>}
      </div>

      {late.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-amber-700 dark:text-amber-500">Late</h2>
          {cards(late)}
        </section>
      )}
      {CHECK_INS.map((checkIn) => {
        const some = due.filter((i) => i.checkIn === checkIn);
        if (some.length === 0) return null;
        return (
          <section key={checkIn} className="flex flex-col gap-3">
            <h2 className="text-lg font-medium">{CHECK_IN_NAMES[checkIn]}</h2>
            {cards(some)}
          </section>
        );
      })}
      <ProgramList programs={programs} today={today} />
      <ChoreList chores={chores} today={today} />
      {done.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">Done today</h2>
          <ul className="flex flex-col divide-y divide-zinc-200 dark:divide-zinc-800">
            {done.map((item) => (
              <li key={item.key} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span>
                  {item.isSkipped ? "Skipped:" : "✓"} {item.name}
                  <span className="block text-zinc-600 dark:text-zinc-400">
                    <About item={item} />
                  </span>
                </span>
                <button
                  type="button"
                  aria-label={`Undo ${item.name}`}
                  disabled={undoPending}
                  onClick={() => undo.run(item.kind, item.tickIds)}
                  className="shrink-0 underline"
                >
                  Undo
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {upcoming.length > 0 && (
        <details>
          <summary>Next 7 days ({upcoming.length})</summary>
          <ul className="flex flex-col divide-y divide-zinc-200 dark:divide-zinc-800">
            {upcoming.map((item) => (
              <li key={item.key} className="py-2 text-sm">
                <p className="font-medium">{formatCalendarDay(item.date)}</p>
                {/* Done a day or two early, e.g. when there's help. A repeating one waits for its turn. */}
                {item.kind === "batches" ? (
                  <ul>
                    <TaskCard item={item} today={today} rooms={rooms} onSaved={setLast} />
                  </ul>
                ) : (
                  <>
                    {item.name}
                    <span className="block text-zinc-600 dark:text-zinc-400">
                      <About item={item} />
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {unknown > 0 && (
        <p className="text-sm text-zinc-500">
          {batchCount(unknown)} of autoflowers {unknown === 1 ? "has" : "have"} no known sown date, so tasks by days since sown don&apos;t show for {unknown === 1 ? "it" : "them"}. Give {unknown === 1 ? "it" : "them"} one with &quot;Fix a mistake&quot;.
        </p>
      )}
      {noTime > 0 && (
        <p className="text-sm text-zinc-500">
          {batchCount(noTime)} in flower {noTime === 1 ? "has" : "have"} no flowering time, so tasks before the harvest don&apos;t show for {noTime === 1 ? "it" : "them"}. Add one on the strain or pheno.
        </p>
      )}
      {/* At the bottom of the screen, so ticking one task after the other never moves the list. */}
      {(last || undo.error) && (
        <div className="sticky bottom-0 z-10 -mx-3 flex items-center justify-between gap-3 border-t border-zinc-200 bg-background px-3 py-2 text-sm dark:border-zinc-800">
          {undo.error ? (
            <p role="alert" className="text-red-600">
              {undo.error}
            </p>
          ) : (
            <p role="status" className="text-green-700">
              {last?.text}
            </p>
          )}
          {last && last.ids.length > 0 && (
            <button type="button" disabled={undoPending} onClick={() => undo.run(last.kind, last.ids)} className="shrink-0 underline">
              Undo
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** Takes ticks (events) or checks back. */
function useUndo(onDone: () => void) {
  const [{ error }, run, pending] = useSaveAction(
    async (_prev: { error?: string }, { kind, ids }: { kind: Item["kind"]; ids: string[] }) => {
      const result = await (kind === "run" ? undoChecks(ids) : undoTicks(ids));
      if (result.ok) onDone();
      return { error: result.error };
    },
    {},
  );
  return [
    { error, run: (kind: Item["kind"], ids: string[]) => startTransition(() => run({ kind, ids })) },
    pending,
  ] as const;
}

/** The run, the batches' day today, and how many batches it's for. */
function About({ item }: { item: Item }) {
  const [low, high] = item.days;
  return (
    <>
      <Link href={`/runs/${item.runId}`} className={tapLinkClass}>
        {item.runName}
      </Link>{" "}
      · {countedDays(item.countsFrom, low, high)}
      {item.isEstimated && <EstimatedTag />} · {batchAndPlantCount(item.batches.length, plantTotal(item.batches))}
    </>
  );
}

function TaskCard({
  item,
  today,
  rooms,
  onSaved,
}: {
  item: Item;
  today: string;
  rooms: RoomOption[];
  onSaved: (last: Last) => void;
}) {
  const [isPicking, setIsPicking] = useState(false);
  const [state, save, pending] = useSaveAction(async (_prev: TickTaskState, formData: FormData) => {
    formData.set("runId", item.runId);
    formData.set("taskId", item.taskId);
    formData.set("timeZone", deviceTimeZone());
    const word = formData.get("skipped") === "on" ? "skipped" : "done";
    if (item.kind === "run") {
      const id = crypto.randomUUID();
      formData.set("id", id);
      formData.set("day", item.date);
      const { error, wasTicked } = await (item.onBatches && word === "done" ? checkTurnOnBatches(onBatchesForm(formData, item.batches, today)) : checkTurn(formData));
      if (!error) {
        onSaved(
          wasTicked
            ? { text: `${item.name} was ticked already, maybe on another phone.`, ids: [], kind: "run" }
            : { text: `${item.name}: ${word}.`, ids: [id], kind: "run" },
        );
      }
      return { error };
    }
    const result = await tickTask(formData);
    if (result.saved) {
      const { eventIds, alreadyTicked } = result.saved;
      onSaved({
        text: [
          eventIds.length > 0 && `${item.name}: ${word} on ${batchCount(eventIds.length)}.`,
          alreadyTicked > 0 && `${batchCount(alreadyTicked)} ${alreadyTicked === 1 ? "was" : "were"} ticked already.`,
        ]
          .filter(Boolean)
          .join(" "),
        ids: eventIds,
        kind: "batches",
      });
      setIsPicking(false);
    }
    return result;
  }, {});

  /** All of its batches, today. */
  const saveAll = (isSkipped: boolean) => {
    const formData = new FormData();
    // The day on screen, also if the page is left open past midnight.
    formData.set("date", today);
    if (isSkipped) formData.set("skipped", "on");
    for (const b of item.batches) formData.append("batchId", b.id);
    startTransition(() => save(formData));
  };

  return (
    <li className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
      <div className="flex flex-col">
        <p className="font-medium wrap-anywhere">
          {item.name}
          {item.daysLate > 0 && (
            <span className={`${tagClass} ml-2`}>
              {item.daysLate} {item.daysLate === 1 ? "day" : "days"} late
            </span>
          )}
        </p>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          <About item={item} />
        </p>
        {item.untilDate && <p className="text-sm">On time until {formatCalendarDay(item.untilDate)}</p>}
        {item.daysLate > 0 && <p className="text-sm">Was due {formatCalendarDay(item.date)}</p>}
      </div>
      {state.error && !pending && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}
      {isPicking ? (
        <PickBatches item={item} today={today} rooms={rooms} pending={pending} save={save} onClose={() => setIsPicking(false)} />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-label={`Done: ${item.name}`}
            disabled={pending}
            onClick={() => saveAll(false)}
            className="min-h-12 rounded bg-zinc-900 px-5 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {pending ? "Saving…" : "Done"}
          </button>
          <button
            type="button"
            aria-label={`Skip: ${item.name}`}
            disabled={pending}
            onClick={() => saveAll(true)}
            className={`min-h-12 ${buttonClass}`}
          >
            Skip
          </button>
          {item.kind === "batches" && (
            <button type="button" disabled={pending} onClick={() => setIsPicking(true)} className={`min-h-12 ${buttonClass}`}>
              Details
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/** The longer way: only some batches, another date, or notes. */
function PickBatches({
  item,
  today,
  rooms,
  pending,
  save,
  onClose,
}: {
  item: Item;
  today: string;
  rooms: RoomOption[];
  pending: boolean;
  save: (formData: FormData) => void;
  onClose: () => void;
}) {
  const [tickedIds, setTickedIds] = useState<ReadonlySet<string>>(() => new Set(item.batches.map((b) => b.id)));
  const listed = item.batches.filter((b) => tickedIds.has(b.id));
  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => save(formData));
      }}
      className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
    >
      <fieldset disabled={pending} className="contents">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Date</span>
          <input name="date" type="date" required max={today} defaultValue={today} className={`${inputClass} self-start`} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Notes (optional)</span>
          <textarea name="notes" rows={2} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="skipped" />
          Skipped, not done
        </label>
        <BatchChecklist
          items={item.batches.map((b) => ({
            value: b.id,
            zoneId: b.zoneId,
            isMother: b.isMother,
            plantCount: b.plantCount,
            content: <BatchRow batch={b} />,
          }))}
          rooms={rooms}
          name="batchId"
          ticked={tickedIds}
          onTick={(ids, isTicked) => setTickedIds((prev) => tickedWith(prev, ids, isTicked))}
          startsOpen
        />
      </fieldset>
      <FormBar
        buttons={
          <>
            <button
              type="submit"
              disabled={pending || listed.length === 0}
              className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
            >
              {pending ? "Saving…" : listed.length === 0 ? "Tick some batches" : `Save on ${batchCount(listed.length)}`}
            </button>
            <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
              Cancel
            </button>
          </>
        }
      >
        <TestDatabaseNote />
      </FormBar>
    </form>
  );
}

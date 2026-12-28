"use client";

import Link from "next/link";
import { startTransition, useState, useTransition } from "react";
import { useSaveAction } from "@/app/save-form";
import { KIND_NAMES } from "@/db/program-kinds";
import { skipProgram, tickProgram, tickPrograms, undoProgramTick, type TickProgramState } from "../batches/actions";
import { batchAndPlantCount, plantTotal } from "../batches/batch-count";
import { dayNumber } from "../batches/day-counter";
import { dayIn } from "../batches/event-time";
import { EstimatedTag } from "../batches/estimated-tag";
import { formatCalendarDay } from "../batches/format-day";
import { MAX_NOTES_LENGTH } from "../batches/limits";
import { tagClass } from "../batches/tag-class";
import { TestDatabaseNote } from "../batches/test-database";
import { deviceTimeZone } from "../batches/use-today";
import { Mix, WaterFields } from "../batches/water-fields";
import { amountOver } from "../batches/watering";
import { inputClass } from "../rooms/table-fields";
import { tapLinkClass } from "../tap-size";
import { addDays, DAYS_AHEAD } from "../today/due-tasks";
import { tickFill } from "./fill-turns";
import { daysLate, dueOn, mixFor, sameMix, type TableProgram } from "./programs";

const buttonClass = "min-h-12 rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";
type Due = { p: TableProgram; due: string };

/** Feeding and IPM on Today (T24): what to mix for each table now, what was just done, and what's coming. */
export function ProgramList({ programs, today }: { programs: TableProgram[]; today: string }) {
  const timeZone = deviceTimeZone();
  const [errors, setErrors] = useState<string[]>([]);
  const all = programs
    .flatMap((p): Due[] => {
      const due = dueOn(p, timeZone);
      return due ? [{ p, due }] : [];
    })
    .toSorted((a, b) => a.due.localeCompare(b.due));
  const now = all.filter((d) => d.due <= today);
  const soon = all.filter((d) => d.due > today && d.due <= addDays(today, DAYS_AHEAD));
  const done = programs.filter((p) => p.last && (p.last.day === today || dayIn(timeZone, p.last.checkedAt) === today));
  const waiting = programs.filter((p) => p.isWaiting && p.batches.length > 0);
  if (now.length + soon.length + done.length + waiting.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Feeding and IPM</h2>
      {/* Up here, since a card is drawn anew once some of its tables are done. */}
      {errors.length > 0 && (
        <ul role="alert" className="text-sm text-red-600">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {now.length > 0 && (
        <ul className="flex flex-col gap-3">
          {sameMix(now).map((same) =>
            same.length > 1 ? (
              <ManyCard key={`${same[0].p.next.stepId} ${same.map((d) => d.p.id).join(" ")}`} dues={same} today={today} onErrors={setErrors} />
            ) : (
              <TurnCard key={`${same[0].p.id}:${same[0].p.next.turn}`} {...same[0]} today={today} />
            ),
          )}
        </ul>
      )}
      {done.length > 0 && (
        <ul className="flex flex-col divide-y divide-zinc-200 dark:divide-zinc-800">
          {done.map((p) => (
            <DoneRow key={p.last!.id} p={p} last={p.last!} />
          ))}
        </ul>
      )}
      {soon.length > 0 && (
        <details>
          <summary>Feeding and IPM, next 7 days ({soon.length})</summary>
          <ul className="flex flex-col gap-3 pt-1">
            {soon.map((d) => (
              <TurnCard key={`${d.p.id}:${d.p.next.turn}`} {...d} today={today} />
            ))}
          </ul>
        </details>
      )}
      {/* So a table that was flipped on a veg program isn't just quiet (T289). */}
      {waiting.length > 0 && (
        <details>
          <summary>No step for now ({waiting.length})</summary>
          <ul className="flex flex-col gap-2 pt-1 text-sm">
            {waiting.map((p) => (
              <li key={p.id} className="wrap-anywhere">
                <Where p={p} />: no step for {p.flowerDay === 0 ? "before flower" : `flower day ${p.flowerDay}`}.
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

const placeName = (p: TableProgram) => [p.roomName, p.tableName].filter(Boolean).join(" · ");

function Where({ p }: { p: TableProgram }) {
  return (
    <>
      <Link href={p.isReservoir ? `/reservoirs/${p.tableId}` : `/rooms/${p.roomId}/plants`} className={tapLinkClass}>
        {placeName(p)}
      </Link>{" "}
      · {p.programName} ({KIND_NAMES[p.kind]})
    </>
  );
}

function DoneRow({ p, last }: { p: TableProgram; last: NonNullable<TableProgram["last"]> }) {
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <li className="flex items-center justify-between gap-3 py-2 text-sm">
      <span className="wrap-anywhere">
        {last.isSkipped ? "Skipped:" : "✓"} {last.name}
        <span className="block text-zinc-600 dark:text-zinc-400">
          <Where p={p} />
        </span>
        {error && !pending && (
          <span role="alert" className="block text-red-600">
            {error}
          </span>
        )}
      </span>
      <button
        type="button"
        aria-label={`Undo ${last.name} on ${p.tableName}`}
        disabled={pending}
        onClick={() =>
          start(async () => {
            try {
              setError((await undoProgramTick(last.id)).error);
            } catch {
              setError("Couldn't reach the app. Check the connection and try again.");
            }
          })
        }
        className="shrink-0 underline"
      >
        Undo
      </button>
    </li>
  );
}

/** tickProgram or skipProgram. */
type Send = (formData: FormData) => Promise<TickProgramState>;

/** Ladybugs aren't mixed by the gallon: the amount is for what's fed or sprayed from a recipe. */
const amountOf = (p: TableProgram) => (p.kind === "pest" && !p.next.recipe ? undefined : p.amount);

/** What a turn's tick sends, with new IDs each time. Only "Try again", after no answer, sends the same ones. */
function addTurn(formData: FormData, { id, next, kind, batches }: TableProgram): FormData {
  formData.set("id", crypto.randomUUID());
  formData.set("wateringId", crypto.randomUUID());
  formData.set("tableProgramId", id);
  formData.set("turn", String(next.turn));
  formData.set("stepId", next.stepId);
  formData.set("stepName", next.name);
  formData.set("recipeId", next.recipe?.id ?? "");
  formData.set("kind", kind);
  formData.set("timeZone", deviceTimeZone());
  formData.delete("note");
  for (const b of batches) formData.append("note", `${b.id}:${crypto.randomUUID()}`);
  return formData;
}

/** A turn done as planned, today. */
function plannedForm(p: TableProgram, today: string): FormData {
  const formData = new FormData();
  formData.set("date", today);
  const amount = amountOf(p);
  if (amount) {
    formData.set("amount", String(amount.amount));
    formData.set("unit", amount.unit);
    formData.set("measuredAs", amount.measuredAs);
  }
  return addTurn(formData, p);
}

/** A warning, never a block: what's fine in flower differs by product and grower. */
function FlowerWarning({ kind, batches, today }: Pick<TableProgram, "kind" | "batches"> & { today: string }) {
  const flowering = batches.filter((b) => b.stage === "Flower" && b.stageStartedAt);
  if (kind !== "pest" || flowering.length === 0) return null;
  const days = flowering.map((b) => dayNumber(b.stageStartedAt!, { today, timeZone: deviceTimeZone() })).toSorted((a, b) => a - b);
  return (
    <p className="text-sm text-amber-700 dark:text-amber-500">
      In flower, day {days[0]}
      {days.at(-1)! > days[0] && ` to ${days.at(-1)}`}
      {flowering.some((b) => b.isStageStartEstimated) && <EstimatedTag />}. Check the label before you spray.
    </p>
  );
}

type Sent = { name: string; formData: FormData };

/**
 * Tables on the same step with the same amount (T287): one total to mix and one tick. Each table is still
 * saved and undone by itself, so one that changed since doesn't hold up the others.
 */
function ManyCard({ dues, today, onErrors }: { dues: Due[]; today: string; onErrors: (errors: string[]) => void }) {
  const [{ p: first }] = dues;
  const batches = dues.flatMap((d) => d.p.batches);
  const amount = amountOf(first);
  const gallons = dues.reduce((sum, d) => sum + (mixFor(amount, d.p.batches) ?? 0), 0);
  /** Sent without an answer, to send again as they were. */
  const [left, setLeft] = useState<Sent[]>();
  const [pending, start] = useTransition();
  const run = (sent: Sent[]) =>
    start(async () => {
      try {
        const { error, results = [] } = await tickPrograms(sent.map((s) => s.formData));
        setLeft(undefined);
        if (error) return onErrors([error]);
        onErrors(
          results.flatMap(({ error, warning }, i) =>
            error ? [`${sent[i].name}: ${error}`] : warning ? [`${sent[i].name}: today is before a start date that's only a guess. Tick it by itself.`] : [],
          ),
        );
      } catch {
        setLeft(sent);
        onErrors(["No answer from the app, so some may not be saved. Try again: that never saves one twice."]);
      }
    });
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
      <div className="flex flex-col gap-1">
        <p className="font-medium wrap-anywhere">
          {first.next.name}
          <span className={`${tagClass} ml-2`}>{dues.length} tables</span>
        </p>
        <p className="text-sm text-zinc-600 wrap-anywhere dark:text-zinc-400">
          {[...Map.groupBy(dues, ({ p }) => p.roomId).values()].map((inRoom) => `${inRoom[0].p.roomName}: ${inRoom.map(({ p }) => p.tableName).join(", ")}`).join(" · ")}
          <span className="block">
            {batchAndPlantCount(batches.length, plantTotal(batches))}
            {amount && ` · ${amount.amount.toLocaleString("en-US")} ${amount.unit} ${amount.measuredAs === "per_plant" ? "a plant" : "for each table"}`}
          </span>
        </p>
        <FlowerWarning kind={first.kind} batches={batches} today={today} />
      </div>
      {first.next.recipe && <Mix recipe={first.next.recipe} gallons={gallons || undefined} />}
      <button
        type="button"
        disabled={pending}
        onClick={() => run(left ?? dues.map(({ p }) => ({ name: `${p.roomName} · ${p.tableName}`, formData: plannedForm(p, today) })))}
        className="min-h-12 self-start rounded bg-zinc-900 px-5 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
      >
        {pending ? "Saving…" : left ? "Try again" : `Done on all ${dues.length} tables`}
      </button>
      <details>
        <summary className="text-sm">One table at a time</summary>
        <ul className="flex flex-col gap-3 pt-1">
          {dues.map((d) => (
            <TurnCard key={`${d.p.id}:${d.p.next.turn}`} {...d} today={today} />
          ))}
        </ul>
      </details>
    </li>
  );
}

function TurnCard({ p, due, today }: Due & { today: string }) {
  const { next, batches } = p;
  const [isOpen, setIsOpen] = useState(false);
  const amount = amountOf(p);
  const [asked, setAsked] = useState<FormData>();
  const [unanswered, setUnanswered] = useState<{ formData: FormData; send: Send }>();
  const [state, save, pending] = useSaveAction(async (_prev: TickProgramState, { formData, send }: { formData: FormData; send: Send }): Promise<TickProgramState> => {
    try {
      const result = await send(formData);
      setUnanswered(undefined);
      setAsked(result.warning && formData);
      return result;
    } catch {
      // Only this very save can be sent again: one that was changed would be taken as saved already.
      setUnanswered({ formData, send });
      return { error: "No answer from the app, so it may or may not be saved. Try again: that never saves it twice." };
    }
  }, {});
  const plants = plantTotal(batches);
  const late = daysLate(due, today);
  const gallons = mixFor(amount, batches);
  const tick = p.isReservoir ? tickFill : tickProgram;

  const send = (formData: FormData, how: Send) => startTransition(() => save({ formData: addTurn(formData, p), send: how }));
  const sendPlanned = (how: Send) => startTransition(() => save({ formData: plannedForm(p, today), send: how }));

  return (
    <li className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
      <div className="flex flex-col gap-1">
        <p className="font-medium wrap-anywhere">
          {next.name}
          {late > 0 && (
            <span className={`${tagClass} ml-2`}>
              {late} {late === 1 ? "day" : "days"} late
            </span>
          )}
        </p>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          <Where p={p} />
          <span className="block">
            {batchAndPlantCount(batches.length, plants)}
            {amount && ` · ${amountOver(amount, p.isReservoir ? 1 : batches.length)}`}
          </span>
        </p>
        {due !== today && (
          <p className="text-sm">
            {late > 0 ? "Was due" : "Due"} {formatCalendarDay(due)}
          </p>
        )}
        {p.kind === "feeding" && p.fedBy && <p className="text-sm">On {p.fedBy}. Done logs a watering by hand, not a fill.</p>}
        {p.isReservoir && <p className="text-sm">Done logs that it was emptied and filled new.</p>}
        <FlowerWarning kind={p.kind} batches={batches} today={today} />
      </div>
      {!isOpen && next.recipe && <Mix recipe={next.recipe} gallons={gallons} />}
      {state.error && !pending && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}
      {state.wasTicked && !pending && (
        <p role="status" className="text-sm">
          This was ticked already, maybe on another phone.
        </p>
      )}
      {asked && state.warning && !pending && (
        <div className="flex flex-col items-start gap-2 text-sm">
          <p className="text-amber-700 dark:text-amber-500">
            That day is before the start date of {state.warning.batches.map((b) => b.name).join(", ")}, which is only a guess. The start would move back to fit it.
          </p>
          <button
            type="button"
            onClick={() => {
              asked.set("acceptedWarning", state.warning!.key);
              send(asked, tick);
            }}
            className={buttonClass}
          >
            Save it anyway
          </button>
        </div>
      )}
      {unanswered && !pending && (
        <button type="button" onClick={() => startTransition(() => save(unanswered))} className={`self-start ${buttonClass}`}>
          Try again
        </button>
      )}
      {isOpen ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(new FormData(e.currentTarget), tick);
          }}
          className="flex flex-col gap-4"
        >
          <fieldset disabled={pending || !!unanswered} className="contents">
            <WaterFields plants={plants} turn={{ amount, recipe: next.recipe, isFeeding: p.kind === "feeding", isTank: p.isReservoir }} />
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium">Day you did it</span>
              <input name="date" type="date" required min={p.last?.day} max={today} defaultValue={today} className={`${inputClass} self-start`} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium">Notes (optional)</span>
              <textarea name="notes" rows={2} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
            </label>
          </fieldset>
          <TestDatabaseNote />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={pending || !!unanswered} className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900">
              {pending ? "Saving…" : p.isReservoir ? "Save the fill" : `Save on ${batchAndPlantCount(batches.length, plants)}`}
            </button>
            <button type="button" disabled={pending} onClick={() => setIsOpen(false)} className="px-4 py-2">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-label={`Done: ${next.name} on ${p.tableName}`}
            disabled={pending || !!unanswered}
            onClick={() => sendPlanned(tick)}
            className="min-h-12 rounded bg-zinc-900 px-5 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {pending ? "Saving…" : "Done"}
          </button>
          <button type="button" aria-label={`Skip: ${next.name} on ${p.tableName}`} disabled={pending || !!unanswered} onClick={() => sendPlanned(skipProgram)} className={buttonClass}>
            Skip
          </button>
          <button type="button" aria-label={`Details: ${next.name} on ${p.tableName}`} disabled={pending || !!unanswered} onClick={() => setIsOpen(true)} className={buttonClass}>
            Details
          </button>
        </div>
      )}
    </li>
  );
}

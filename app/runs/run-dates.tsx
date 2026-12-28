"use client";

import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { fixEventDate, type FixDateState } from "../batches/actions";
import { BatchChecklist, tickedWith } from "../batches/batch-checklist";
import { batchCount } from "../batches/batch-count";
import type { RoomOption } from "../batches/batch-form";
import { EstimatedTag } from "../batches/estimated-tag";
import { EVENT_NAMES } from "../batches/event-names";
import { StepDateField } from "../batches/existing-fields";
import { FormBar, KeepInView } from "../batches/form-bar";
import { formatDay } from "../batches/format-day";
import { MAX_NOTES_LENGTH } from "../batches/limits";
import { TestDatabaseNote } from "../batches/test-database";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { runDateGroups, type RunDate } from "./run-checks";

export type RunDateOption = RunDate & {
  /** Strain and pheno, e.g. "Gelato #4". */
  name: string;
  label: string;
  zoneId?: string;
  /** Split originals only: how many batches follow this date, and how many of them aren't in this run. */
  followers?: number;
  outside?: number;
};

const key = (g: RunDate[]) => `${g[0].type} ${formatDay(g[0].occurredAt)}`;

/** The run's stage dates by day, each with "Wrong date" for all of its batches at once (T57). */
export function RunDates({
  dates,
  archivedCount,
  rooms,
}: {
  dates: RunDateOption[];
  /** Batches whose dates can't be fixed until they're unarchived. */
  archivedCount: number;
  rooms: RoomOption[];
}) {
  // Empty on the server, which doesn't know which day a moment is on here.
  const today = useToday();
  const [open, setOpen] = useState<string>();
  // Kept here, since a fixed date's own row goes away.
  const [saved, setSaved] = useState<string>();
  if (!today) return null;
  const groups = runDateGroups(dates, deviceTimeZone());
  if (groups.length === 0) return <p className="text-sm text-zinc-500">No dates yet.</p>;
  const veg = groups.filter((g) => g[0].type === "to_veg");
  const flower = groups.filter((g) => g[0].type !== "to_veg");

  return (
    <div className="flex flex-col gap-3">
      {saved && (
        <p role="status" className="text-sm text-green-700">
          {saved}
        </p>
      )}
      {rows(flower)}
      {/* Folded, since plants often went to veg on many different days. */}
      {veg.length > 0 && (
        <details open={flower.length === 0 || undefined}>
          <summary>To veg dates ({veg.length})</summary>
          {rows(veg)}
        </details>
      )}
      {archivedCount > 0 && (
        <p className="text-sm text-zinc-500">
          {batchCount(archivedCount)} {archivedCount === 1 ? "is" : "are"} archived, so {archivedCount === 1 ? "its" : "their"} dates aren&apos;t here.
        </p>
      )}
    </div>
  );

  function rows(some: RunDateOption[][]) {
    return (
      <ul className="flex flex-col divide-y divide-zinc-200 dark:divide-zinc-800">
        {some.map((g) => (
          <li key={key(g)} className="flex flex-col gap-2 py-2">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm">
                {EVENT_NAMES[g[0].type]} {formatDay(g[0].occurredAt)}
                {g.some((d) => d.isEstimated) && <EstimatedTag />}
                <span className="block text-zinc-600 dark:text-zinc-400">
                  {batchCount(g.reduce((n, d) => n + (d.followers ?? 1) - (d.outside ?? 0), 0))}
                </span>
              </p>
              {open !== key(g) && (
                <button
                  type="button"
                  onClick={() => {
                    setSaved(undefined);
                    setOpen(key(g));
                  }}
                  className="shrink-0 rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
                >
                  Wrong date
                </button>
              )}
            </div>
            {open === key(g) && (
              <WrongDate
                group={g}
                rooms={rooms}
                onClose={(text) => {
                  setOpen(undefined);
                  setSaved(text);
                }}
              />
            )}
          </li>
        ))}
      </ul>
    );
  }
}

function WrongDate({
  group,
  rooms,
  onClose,
}: {
  group: RunDateOption[];
  rooms: RoomOption[];
  onClose: (saved?: string) => void;
}) {
  const [tickedIds, setTickedIds] = useState<ReadonlySet<string>>(() => new Set(group.map((d) => d.eventId)));
  const [changedSince, setChangedSince] = useState(false);
  const picked = group.filter((d) => tickedIds.has(d.eventId));
  const outside = picked.reduce((n, d) => n + (d.outside ?? 0), 0);
  // Like the row above: a split original counts as the batches that follow its date.
  const count = picked.reduce((n, d) => n + (d.followers ?? 1), 0);
  const [state, save, pending] = useSaveAction(async (_prev: FixDateState, formData: FormData) => {
    const result = await fixEventDate(formData);
    if (result.ok) {
      const moved = result.withMovedStart ?? (result.startMovedTo ? 1 : 0);
      onClose(
        `${EVENT_NAMES[group[0].type]}: date changed on ${batchCount(count)}.` +
          // It changes other day counts too, so say it like the other forms do.
          (moved > 0
            ? ` The start of ${batchCount(moved)} was only a guess, so it moved back to fit.`
            : ""),
      );
    }
    return result;
  }, {});
  const shown = pending || changedSince ? {} : state;

  return (
    <KeepInView>
      <form
        // Not action={save}: React clears the form after an action, even a failed one.
        onSubmit={(e) => {
          e.preventDefault();
          // Exact dates come first in the group: only one of those can take the rest along.
          const [lead, ...others] = picked;
          if (!lead) return;
          const formData = new FormData(e.currentTarget);
          formData.set("batchId", lead.batchId);
          formData.set("eventId", lead.eventId);
          for (const d of others) formData.append("alsoEventId", d.eventId);
          formData.set("timeZone", deviceTimeZone());
          formData.set("acceptedWarning", shown.warning ?? "");
          setChangedSince(false);
          startTransition(() => save(formData));
        }}
        onChange={() => setChangedSince(true)}
        className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
      >
        <fieldset disabled={pending} className="contents">
          <StepDateField field="right" label="Right date" startsStage={() => group[0].type} />
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Reason (optional)</span>
            <textarea name="notes" rows={2} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
          </label>
          <BatchChecklist
            items={group.map((d) => ({
              value: d.eventId,
              zoneId: d.zoneId,
              content: (
                <>
                  {d.name} <span className="text-zinc-500">{d.label}</span>
                  {d.isEstimated && <EstimatedTag />}
                  {d.followers !== undefined && (
                    <span className="block text-zinc-600 dark:text-zinc-400">
                      Split since: {batchCount(d.followers)} {d.followers === 1 ? "follows" : "follow"} this date
                    </span>
                  )}
                </>
              ),
            }))}
            rooms={rooms}
            name="tickedEvent"
            ticked={tickedIds}
            // Everything in it starts ticked, so it can be seen.
            startsOpen
            onTick={(ids, isTicked) => {
              setChangedSince(true);
              setTickedIds((prev) => tickedWith(prev, ids, isTicked));
            }}
          />
          {outside > 0 && (
            <p className="text-sm text-amber-700 dark:text-amber-500">
              Also changes {batchCount(outside)} that {outside === 1 ? "isn't" : "aren't"} in this run, split from the same plants.
            </p>
          )}
        </fieldset>
        {(shown.error || shown.warning) && (
          <KeepInView on={state}>
            <div role="alert" className="flex flex-col gap-1 text-sm">
              {shown.error && <p className="text-red-600">{shown.error}</p>}
              {shown.blocked && (
                <ul className="list-disc pl-5 text-red-600">
                  {shown.blocked.map((b) => (
                    <li key={b.id}>
                      {b.name}: {b.reason}
                    </li>
                  ))}
                </ul>
              )}
              {shown.warning && (
                <p className="text-amber-700 dark:text-amber-500">{shown.warning} Check the date, or change it anyway.</p>
              )}
            </div>
          </KeepInView>
        )}
        <FormBar
          buttons={
            <>
              <button
                type="submit"
                disabled={pending || picked.length === 0}
                className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
              >
                {pending
                  ? "Saving…"
                  : picked.length === 0
                    ? "Tick some batches"
                    : shown.warning
                      ? "Change anyway"
                      : `Change the date on ${batchCount(count)}`}
              </button>
              <button type="button" onClick={() => onClose()} disabled={pending} className="px-4 py-2">
                Cancel
              </button>
            </>
          }
        >
          <TestDatabaseNote />
        </FormBar>
      </form>
    </KeepInView>
  );
}

const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

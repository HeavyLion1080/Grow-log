"use client";

import Link from "next/link";
import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { tapLinkClass } from "../tap-size";
import { setRunSchedule, type RunState } from "./actions";

/** The run's schedule, and a form to pick, change or take it off (T17). */
export function SchedulePick({
  runId,
  schedule,
  schedules,
}: {
  runId: string;
  schedule?: { id: string; name: string };
  schedules: { id: string; name: string }[];
}) {
  const [opened, setOpened] = useState<string>();
  const [state, save, pending] = useSaveAction(async (_prev: RunState, formData: FormData) => {
    const result = await setRunSchedule(formData);
    if (result.ok) setOpened(undefined);
    return result;
  }, {});

  if (opened === undefined) {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {schedule ? (
          <>
            <span>
              Schedule:{" "}
              <Link href={`/schedules/${schedule.id}`} className={tapLinkClass}>
                {schedule.name}
              </Link>
            </span>
            <Link href="/today" className={tapLinkClass}>
              What&apos;s due today
            </Link>
          </>
        ) : (
          schedules.length === 0 && (
            <span>
              No schedule. <Link href="/schedules" className={tapLinkClass}>Make one</Link> to see what&apos;s due each day.
            </span>
          )
        )}
        {schedules.length > 0 && (
          <button
            type="button"
            onClick={() => setOpened(schedule?.id ?? "")}
            className="rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
          >
            {schedule ? "Change schedule" : "Pick a schedule"}
          </button>
        )}
      </div>
    );
  }
  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("runId", runId);
        formData.set("opened", opened);
        startTransition(() => save(formData));
      }}
      className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
    >
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Schedule</span>
        <select
          name="scheduleId"
          defaultValue={opened}
          className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
        >
          <option value="">No schedule</option>
          {schedules.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <span className="text-xs text-zinc-500">It starts counting today, so nothing from before shows as late.</span>
      </label>
      {state.error && !pending && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={() => setOpened(undefined)} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}

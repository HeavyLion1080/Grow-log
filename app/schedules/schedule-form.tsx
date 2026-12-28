"use client";

import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { CancelAdd, useAddForm } from "../add-menu";
import { createSchedule, removeSchedule, renameSchedule, type ScheduleState } from "./actions";
import { MAX_SCHEDULE_NAME } from "./task-checks";

const inputClass = "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";
const saveClass =
  "self-start rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900";
const quietClass = "rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";

/** Adds a schedule, empty or as a copy, then opens it, since tasks are added on its page. */
export function ScheduleForm({ schedules }: { schedules: { id: string; name: string }[] }) {
  const router = useRouter();
  const add = useAddForm();
  const [state, save, pending] = useSaveAction(async (_prev: ScheduleState, formData: FormData) => {
    const result = await createSchedule(formData);
    if (result.id) {
      // Next keeps this page, so Back would show the form with the old name.
      add?.close();
      router.push(`/schedules/${result.id}`);
    }
    return result;
  }, {});
  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => save(formData));
      }}
      className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
    >
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Name of a new schedule</span>
        <input name="name" required maxLength={MAX_SCHEDULE_NAME} placeholder="9 week flower" className={inputClass} />
      </label>
      {schedules.length > 0 && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Start with</span>
          <select name="copyId" className={inputClass}>
            <option value="">No tasks</option>
            {schedules.map((s) => (
              <option key={s.id} value={s.id}>
                A copy of {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <ErrorText state={state} pending={pending} />
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={saveClass}>
          {pending ? "Adding…" : "Add schedule"}
        </button>
        <CancelAdd pending={pending} />
      </div>
    </form>
  );
}

function ErrorText({ state, pending }: { state: ScheduleState; pending: boolean }) {
  if (!state.error || pending) return null;
  return (
    <p role="alert" className="text-sm text-red-600">
      {state.error}
    </p>
  );
}

/** Rename, and Remove once no run uses it. */
export function EditSchedule({ id, name, isUsed }: { id: string; name: string; isUsed: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState<"rename" | "remove">();
  // The name when the form opened, so a rename on another phone isn't overwritten unseen.
  const [opened, setOpened] = useState(name);
  const [state, save, pending] = useSaveAction(async (_prev: ScheduleState, formData: FormData | undefined) => {
    const result = await (formData ? renameSchedule(formData) : removeSchedule(id));
    if (result.ok) {
      setOpen(undefined);
      if (!formData) router.replace("/schedules");
    }
    return result;
  }, {});

  if (open === "rename") {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          formData.set("scheduleId", id);
          formData.set("opened", opened);
          startTransition(() => save(formData));
        }}
        className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
      >
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Name</span>
          <input name="name" required maxLength={MAX_SCHEDULE_NAME} defaultValue={opened} className={inputClass} />
        </label>
        <ErrorText state={state} pending={pending} />
        <div className="flex gap-2">
          <button type="submit" disabled={pending} className={saveClass}>
            {pending ? "Saving…" : "Save"}
          </button>
          <button type="button" onClick={() => setOpen(undefined)} disabled={pending} className="px-4 py-2">
            Cancel
          </button>
        </div>
      </form>
    );
  }
  if (open === "remove") {
    return (
      <div className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800">
        <p>Remove the schedule &quot;{name}&quot; and its tasks? What was ticked before stays on its batches.</p>
        <ErrorText state={state} pending={pending} />
        <button type="button" disabled={pending} onClick={() => startTransition(() => save(undefined))} className={saveClass}>
          {pending ? "Removing…" : "Remove schedule"}
        </button>
        <button type="button" onClick={() => setOpen(undefined)} disabled={pending} className="self-start underline">
          Cancel
        </button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => {
          setOpened(name);
          setOpen("rename");
        }}
        className={quietClass}
      >
        Rename
      </button>
      {!isUsed && (
        <button type="button" onClick={() => setOpen("remove")} className={quietClass}>
          Remove schedule
        </button>
      )}
    </div>
  );
}

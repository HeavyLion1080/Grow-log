"use client";

import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { CHECK_IN_NAMES, CHECK_INS, type CountsFrom } from "@/db/schedule-types";
import { TrainingPick } from "../batches/see-inputs";
import { KeepInView } from "../batches/form-bar";
import { tagClass } from "../batches/tag-class";
import { removeTask, saveTask, type ScheduleState } from "./actions";
import { MAX_EVERY_DAYS, MAX_TASK_DAY, MAX_TASK_NAME, taskValues, taskWhen, type TaskFields } from "./task-checks";

const inputClass = "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";
const quietClass = "rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";
const saveClass = "rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900";

export type Task = TaskFields & { id: string };

/** Adds a task. It stays open for the next one, and says what was added. */
export function AddTask({ scheduleId, runNames }: { scheduleId: string; runNames: string[] }) {
  // Goes up after a save, to start over with an empty form.
  const [saved, setSaved] = useState<{ count: number; name?: string }>({ count: 0 });
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <h2 className="font-medium">Add a task</h2>
      {saved.name && (
        <p role="status" className="text-sm text-green-700">
          Added {saved.name}.
        </p>
      )}
      <TaskForm
        key={saved.count}
        scheduleId={scheduleId}
        runNames={runNames}
        onSaved={(name) => setSaved(({ count }) => ({ count: count + 1, name }))}
      />
    </section>
  );
}

/** One task on the schedule's page, with Edit and Remove. */
export function TaskRow({ scheduleId, task, runNames }: { scheduleId: string; task: Task; runNames: string[] }) {
  const [open, setOpen] = useState<"edit" | "remove">();
  const [state, remove, pending] = useSaveAction(
    async (): Promise<ScheduleState> => removeTask(scheduleId, task.id),
    {} as ScheduleState,
  );
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 wrap-anywhere">
          {task.name}
          <span className="block text-sm text-zinc-600 dark:text-zinc-400">
            {taskWhen(task)} <span className={tagClass}>{CHECK_IN_NAMES[task.checkIn]}</span>
            {task.training && <span className={`${tagClass} ml-1`}>training: {task.training}</span>}
          </span>
        </p>
        {!open && (
          <div className="flex shrink-0 gap-2">
            <button type="button" aria-label={`Edit ${task.name}`} onClick={() => setOpen("edit")} className={quietClass}>
              Edit
            </button>
            <button type="button" aria-label={`Remove ${task.name}`} onClick={() => setOpen("remove")} className={quietClass}>
              Remove
            </button>
          </div>
        )}
      </div>
      {open === "edit" && (
        <KeepInView>
          <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
            <TaskForm
              scheduleId={scheduleId}
              task={task}
              runNames={runNames}
              onSaved={() => setOpen(undefined)}
              onCancel={() => setOpen(undefined)}
            />
          </div>
        </KeepInView>
      )}
      {open === "remove" && (
        <div className="flex flex-col gap-2 text-sm">
          <p>
            Take this off the schedule{runNames.length > 0 && `, also for ${runNames.join(", ")}`}? What was ticked before stays.
          </p>
          {state.error && !pending && (
            <p role="alert" className="text-red-600">
              {state.error}
            </p>
          )}
          <button type="button" disabled={pending} onClick={() => startTransition(() => remove())} className={`self-start ${saveClass}`}>
            {pending ? "Removing…" : "Remove task"}
          </button>
          <button type="button" onClick={() => setOpen(undefined)} disabled={pending} className="self-start underline">
            Cancel
          </button>
        </div>
      )}
    </li>
  );
}

function TaskForm({
  scheduleId,
  task,
  runNames,
  onSaved,
  onCancel,
}: {
  scheduleId: string;
  task?: Task;
  runNames: string[];
  onSaved: (name: string) => void;
  onCancel?: () => void;
}) {
  // The task when the form opened, so a change on another phone isn't overwritten unseen.
  const [opened] = useState(task);
  const [from, setFrom] = useState<CountsFrom>(opened?.countsFrom ?? "flower");
  const isBack = from === "harvest";
  const [repeats, setRepeats] = useState(opened ? opened.everyDays !== null : false);
  const [state, save, pending] = useSaveAction(async (_prev: ScheduleState, formData: FormData) => {
    const result = await saveTask(formData);
    if (result.ok) onSaved(String(formData.get("name") ?? "").trim());
    return result;
  }, {}, (s) => s.ok === true);

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("scheduleId", scheduleId);
        if (opened) {
          formData.set("taskId", opened.id);
          formData.set("opened", taskValues(opened));
          // The choice isn't shown on an edit, since it can't change.
          formData.set("repeats", repeats ? "repeat" : "once");
        }
        startTransition(() => save(formData));
      }}
      className="flex flex-col gap-4"
    >
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Task</span>
        <input name="name" required maxLength={MAX_TASK_NAME} placeholder="Defoliate" defaultValue={opened?.name} className={inputClass} />
      </label>
      {!opened && (
        <fieldset className="flex flex-wrap gap-x-6">
          <legend className="text-sm font-medium">How often?</legend>
          <label className="flex min-h-11 items-center gap-2">
            <input type="radio" name="repeats" value="once" checked={!repeats} onChange={() => setRepeats(false)} />
            Once
          </label>
          <label className="flex min-h-11 items-center gap-2">
            <input type="radio" name="repeats" value="repeat" checked={repeats} onChange={() => setRepeats(true)} />
            It repeats
          </label>
        </fieldset>
      )}
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Counts from</span>
        <select name="countsFrom" value={from} onChange={(e) => setFrom(e.target.value as CountsFrom)} className={inputClass}>
          <option value="flower">Flower day 1</option>
          <option value="veg">Veg day 1</option>
          <option value="sown">The day it was sown (autoflowers only)</option>
          <option value="clone">The day it was cloned, until it goes to veg</option>
          <option value="drying">Drying day 1</option>
          <option value="dried">The day the dry was done, e.g. burping jars</option>
          <option value="harvest">Back from the expected harvest</option>
        </select>
      </label>
      {repeats && <DayBox name="everyDays" label="Every how many days?" max={MAX_EVERY_DAYS} defaultValue={opened?.everyDays ?? 1} />}
      <div className="flex flex-wrap gap-4">
        <DayBox name="day" label={isBack ? "Days before harvest" : repeats ? "From day" : "Day"} max={MAX_TASK_DAY} defaultValue={isBack ? (opened?.untilDay ?? opened?.day) : opened?.day} />
        <DayBox
          name="untilDay"
          label={`${isBack ? "Until days before" : "Until day"}${repeats ? "" : " (optional)"}`}
          max={MAX_TASK_DAY}
          defaultValue={(isBack ? opened?.untilDay && opened.day : opened?.untilDay) ?? undefined}
          isOptional={!repeats}
        />
      </div>
      {isBack && (
        <p className="text-xs text-zinc-500">
          Only for batches with a flowering time on their strain or pheno, since the expected harvest comes from that.
        </p>
      )}
      {repeats && (
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" name="onBatches" defaultChecked={opened?.onBatches} />
          Also note it on each batch, e.g. a weekly spray. Not for daily ones.
        </label>
      )}
      <p className="text-xs text-zinc-500">
        {repeats
          ? "Ticked once for the whole run each time, e.g. checking pH."
          : "Saved on each batch, e.g. defoliating. With an until day, it's only late after that."}
      </p>
      {!repeats && (
        <>
          <TrainingPick label="Is it a training? (optional)" empty="No" required={false} defaultValue={opened?.training} />
          <p className="text-xs text-zinc-500">
            If it is, ticking it done logs the training too, and the app asks how each batch responded. Batches
            ticked before stay as they are.
          </p>
        </>
      )}
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Part of the day</span>
        <select name="checkIn" defaultValue={opened?.checkIn ?? "garden"} className={inputClass}>
          {CHECK_INS.map((c) => (
            <option key={c} value={c}>
              {CHECK_IN_NAMES[c]}
            </option>
          ))}
        </select>
      </label>
      {opened && (
        <p className="text-xs text-zinc-500">For a different job, add a new task: batches this was ticked on aren&apos;t asked again.</p>
      )}
      {opened && runNames.length > 0 && (
        <p className="text-sm text-amber-700 dark:text-amber-500">Also changes it for {runNames.join(", ")}.</p>
      )}
      {state.error && !pending && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={saveClass}>
          {pending ? "Saving…" : opened ? "Save" : "Add task"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={pending} className="px-4 py-2">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

function DayBox({
  name,
  label,
  max,
  defaultValue,
  isOptional,
}: {
  name: string;
  label: string;
  max: number;
  defaultValue?: number;
  isOptional?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">{label}</span>
      <input
        name={name}
        type="number"
        inputMode="numeric"
        min={1}
        max={max}
        step={1}
        required={!isOptional}
        defaultValue={defaultValue}
        className={`${inputClass} w-28`}
      />
    </label>
  );
}

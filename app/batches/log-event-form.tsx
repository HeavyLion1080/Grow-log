"use client";

import { startTransition, useActionState, useState } from "react";
import { TagPicker } from "../notes/tag-picker";
import { logEvent, type LogEventState } from "./actions";
import { MAX_NOTES_LENGTH } from "./limits";
import { MovedStartNote } from "./moved-start-note";
import { stepsFor, type Step } from "./stage-order";
import { TestDatabaseNote } from "./test-database";
import { deviceTimeZone, useToday } from "./use-today";
import { WeightInput } from "./weight-input";
import { isWeightType } from "./weights";

const initialState: LogEventState = {};
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";
const actionButtonClass =
  "min-h-12 rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";
const submitClass =
  "rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900";

type Choice = Step | "loss" | "herm" | "note";
const LABELS: Record<Choice, string> = {
  rooted: "Rooted",
  to_veg: "To veg",
  flipped: "Flip",
  flowering: "Started flowering",
  harvested: "Harvested",
  dry_done: "Dry done",
  archived: "Archive",
  loss: "Loss",
  herm: "Herm",
  note: "Note",
};

type BatchProps = {
  batchId: string;
  isClone: boolean;
  isAutoflower: boolean;
  plantCount: number;
};

/** A Log event button that opens the choices, then a form for the one picked. */
export function LogEvent({ batchId, isClone, isAutoflower, plantCount }: BatchProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [choice, setChoice] = useState<Choice>();

  function close() {
    setIsOpen(false);
    setChoice(undefined);
  }

  if (!isOpen) {
    return (
      <button type="button" onClick={() => setIsOpen(true)} className={`mt-2 ${actionButtonClass}`}>
        Log event
      </button>
    );
  }

  if (choice) {
    return (
      <LogEventForm batchId={batchId} type={choice} plantCount={plantCount} onClose={close} />
    );
  }

  const choices: Choice[] = [
    ...stepsFor(isAutoflower).filter((step) => step !== "rooted" || isClone),
    "loss",
    "herm",
    "note",
  ];
  return (
    <div className="mt-3 flex w-full flex-wrap gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
      {choices.map((c) => (
        <button key={c} type="button" onClick={() => setChoice(c)} className={actionButtonClass}>
          {LABELS[c]}
        </button>
      ))}
      <button type="button" onClick={close} className="px-3 py-1 text-sm">
        Cancel
      </button>
    </div>
  );
}

/** An Add note button that opens the note form right away, for a batch's own page. */
export function AddNote({ batchId }: { batchId: string }) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <button type="button" onClick={() => setIsOpen(true)} className={`mt-2 ${actionButtonClass}`}>
        Add note
      </button>
    );
  }
  return <LogEventForm batchId={batchId} type="note" onClose={() => setIsOpen(false)} />;
}

function LogEventForm({
  batchId,
  type,
  plantCount,
  onClose,
}: {
  batchId: string;
  type: Choice;
  /** Only needed for a loss. */
  plantCount?: number;
  onClose: () => void;
}) {
  const [pickedDate, setPickedDate] = useState<string>();
  const today = useToday();

  const [state, save, pending] = useActionState(
    async (_prev: LogEventState, formData: FormData) => {
      const result = await logEvent(formData);
      // Stay open if a later event still decides the stage, to say why it didn't change, or if
      // the start moved back, to say so.
      if (result.ok && !result.hasLaterStage && !result.startMovedTo) onClose();
      return result;
    },
    initialState,
  );

  if (state.ok && (state.hasLaterStage || state.startMovedTo)) {
    return (
      <div className="mt-3 flex w-full flex-col gap-2 text-sm">
        <p className="text-green-700">
          {type === "note" ? "Note" : "Event"} saved.
          {state.hasLaterStage &&
            " The current stage didn't change because this batch has a later stage event."}
        </p>
        {state.startMovedTo && <MovedStartNote movedTo={state.startMovedTo} />}
        <button type="button" onClick={onClose} className="self-start underline">
          Close
        </button>
      </div>
    );
  }

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("batchId", batchId);
        formData.set("type", type);
        formData.set("timeZone", deviceTimeZone());
        // Sends back the warning that was on screen, so a different one still gets shown.
        formData.set("acceptedWarning", state.warning ?? "");
        startTransition(() => save(formData));
      }}
      className="mt-3 flex w-full flex-col gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800"
    >
      <p className="font-medium">{LABELS[type]}</p>
      {type === "flowering" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Pick the day most of the plants showed their first pistils. That&apos;s flower day 1.
        </p>
      )}
      {type === "archived" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          This takes the batch off the list. You can bring it back from Archived batches or its page.
        </p>
      )}

      {type === "herm" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Male flowers or bananas on a female. The batch stays on the list. If it&apos;s only one
          plant, say which in the notes. If you cull it, log a loss too.
        </p>
      )}

      {type === "loss" && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Plants lost ({plantCount} left)</span>
          <input
            name="lossCount"
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={plantCount}
            step={1}
            className={`${inputClass} w-28`}
          />
        </label>
      )}

      {isWeightType(type) && <WeightInput type={type} />}

      {type === "note" && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">What did you notice or do?</span>
          <textarea
            name="notes"
            rows={4}
            required
            maxLength={MAX_NOTES_LENGTH}
            className={inputClass}
          />
        </label>
      )}
      {type === "note" && <TagPicker />}

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Date</span>
        <input
          name="date"
          type="date"
          required
          max={today || undefined}
          value={pickedDate ?? today}
          onChange={(e) => setPickedDate(e.target.value)}
          className={`${inputClass} self-start`}
        />
      </label>

      {type !== "note" && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">
            {type === "loss" ? "Reason (optional)" : "Notes (optional)"}
          </span>
          <textarea name="notes" rows={2} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
        </label>
      )}

      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      {state.warning && !pending && (
        <p className="text-sm text-amber-700 dark:text-amber-500">
          {state.warning} Check the date, or log it anyway.
        </p>
      )}

      <TestDatabaseNote />
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={submitClass}>
          {pending ? "Saving…" : state.warning ? "Log anyway" : "Save"}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}

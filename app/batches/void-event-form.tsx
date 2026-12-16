"use client";

import { startTransition, useActionState, useState } from "react";
import type { EventType } from "@/db/event-types";
import { fixEventDate, voidEvent, type FixDateState } from "./actions";
import { isStart } from "./batch-status";
import { stillStartsStage, type StageStart } from "./day-counter";
import { EstimatedTag } from "./estimated-tag";
import { StepDateField } from "./existing-fields";
import { moveSavedOnStage } from "./existing-steps";
import { MAX_NOTES_LENGTH } from "./limits";
import { formatDay, MovedStartNote } from "./moved-start-note";
import { deviceTimeZone } from "./use-today";

const initialState: FixDateState = {};
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

const EVENT_NAMES: Record<EventType, string> = {
  sown: "Sown",
  cloned: "Cloned",
  rooted: "Rooted",
  moved: "Moved",
  to_veg: "To veg",
  flipped: "Flipped",
  flowering: "Started flowering",
  harvested: "Harvested",
  dry_done: "Dry done",
  archived: "Archived",
  loss: "Loss",
  note: "Note",
  voided: "Voided",
  split: "Split",
};

export type VoidChoice = {
  id: string;
  type: EventType;
  occurredAt: Date;
  /** The date is a guess. */
  isEstimated: boolean;
  zoneName?: string;
  lossCount: number | null;
  notes: string | null;
  /** Why this event can't be voided, if it can't. */
  voidBlocker?: string;
  /** Why this event can't get a new date, if it can't. */
  dateFixBlocker?: string;
};

type Props = {
  batchId: string;
  events: VoidChoice[];
  /** The event that started the current stage. Left out if the list shows no day count for it. */
  stageStart?: StageStart;
  /** The batch was split, so it can't take new events. */
  isSplit?: boolean;
  /** Label of the batch this one was split from, where its earlier events are. */
  splitFrom?: string;
};

/** A Fix a mistake button that lists the batch's events, and voids or re-dates the one picked. */
export function VoidEvent(props: Props) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="mt-2 rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
      >
        Fix a mistake
      </button>
    );
  }
  return <VoidForm {...props} onClose={() => setIsOpen(false)} />;
}

function VoidForm({
  batchId,
  events,
  stageStart,
  isSplit = false,
  splitFrom,
  onClose,
}: Props & { onClose: () => void }) {
  const [isDateFix, setIsDateFix] = useState(true);
  const [pickedId, setPickedId] = useState("");
  const blockerOf = (e: VoidChoice) => (isDateFix ? e.dateFixBlocker : e.voidBlocker);
  // Nothing is picked if switching to "Didn't happen" blocked the event.
  const picked = events.find((e) => e.id === pickedId && !blockerOf(e));
  // Listed newest first. Moves stay locked after a split.
  const takesMove =
    picked && !isSplit && moveSavedOnStage(events.toReversed(), picked, deviceTimeZone());
  const [state, save, pending] = useActionState(
    async (_prev: FixDateState, formData: FormData): Promise<FixDateState> => {
      const result: FixDateState = await (isDateFix ? fixEventDate(formData) : voidEvent(formData));
      // Stay open if the start moved back, to say so.
      if (result.ok && !result.startMovedTo) onClose();
      return result;
    },
    initialState,
  );

  if (state.ok && state.startMovedTo) {
    return (
      <div className="mt-3 flex w-full flex-col gap-2 text-sm">
        <p className="text-green-700">Date changed.</p>
        <MovedStartNote movedTo={state.startMovedTo} />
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
        formData.set("timeZone", deviceTimeZone());
        // Sends back the warning that was on screen, so a different one still gets shown.
        formData.set("acceptedWarning", state.warning ?? "");
        startTransition(() => save(formData));
      }}
      className="mt-3 flex w-full flex-col gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800"
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Which event was a mistake?</legend>
        {events.map((event) => {
          const blocker = blockerOf(event);
          return (
            <label key={event.id} className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="eventId"
                value={event.id}
                required
                checked={picked?.id === event.id}
                onChange={() => setPickedId(event.id)}
                disabled={blocker !== undefined}
                className="mt-1"
              />
              <span className={blocker ? "text-zinc-500" : undefined}>
                {EVENT_NAMES[event.type]}
                {event.zoneName && ` to ${event.zoneName}`}
                {event.lossCount !== null &&
                  ` of ${event.lossCount} ${event.lossCount === 1 ? "plant" : "plants"}`}
                {" · "}
                {formatDay(event.occurredAt)}
                {event.isEstimated && <EstimatedTag />}
                {event.notes && (
                  <span className="block whitespace-pre-wrap text-zinc-500">{event.notes}</span>
                )}
                {blocker && <span className="block text-xs">{blocker}</span>}
              </span>
            </label>
          );
        })}
      </fieldset>
      {splitFrom && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          To fix an event from before the split, open {splitFrom} under Split batches.
        </p>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">What was wrong?</legend>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name="fix"
            checked={isDateFix}
            onChange={() => setIsDateFix(true)}
          />
          Wrong date
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name="fix"
            checked={!isDateFix}
            onChange={() => setIsDateFix(false)}
          />
          Didn&apos;t happen
        </label>
      </fieldset>

      {isDateFix && (
        <StepDateField
          // Starts over on a guess, so a guess isn't saved as an exact date by accident.
          key={picked?.isEstimated ? "guess" : "exact"}
          field="right"
          label="Right date"
          startsAs={picked?.isEstimated ? "ago" : "date"}
          startsStage={(day) =>
            stageStart &&
            picked?.id === stageStart.eventId &&
            stillStartsStage(stageStart, day, deviceTimeZone())
              ? picked.type
              : undefined
          }
        />
      )}

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Reason (optional)</span>
        <textarea name="notes" rows={2} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
      </label>

      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {isDateFix
          ? picked && isStart(picked.type)
            ? "The old event stays saved but no longer counts. The same event is logged on the right date, along with the batch's first move if that came right after it on the same day."
            : `The old event stays saved but no longer counts. The same event is logged on the right date.${
                takesMove
                  ? " The batch's move has no date of its own, so it goes along, unless that would put it on the other side of another move."
                  : ""
              }`
          : isSplit
            ? "The event stays saved but no longer counts. This can't be undone. If it happened after the split, log it on the new batches."
            : "The event stays saved but no longer counts. This can't be undone, but you can log the event again."}
      </p>
      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      {isDateFix && state.warning && !pending && (
        <p className="text-sm text-amber-700 dark:text-amber-500">
          {state.warning} Check the date, or change it anyway.
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {isDateFix
            ? pending
              ? "Saving…"
              : state.warning
                ? "Change anyway"
                : "Change date"
            : pending
              ? "Voiding…"
              : "Void event"}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}

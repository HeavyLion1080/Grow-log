"use client";

import { startTransition, useActionState, useState } from "react";
import type { EventType } from "@/db/event-types";
import { voidEvent, type VoidState } from "./actions";
import { MAX_NOTES_LENGTH } from "./limits";

const initialState: VoidState = {};
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

const EVENT_NAMES: Record<EventType, string> = {
  sown: "Sown",
  cloned: "Cloned",
  rooted: "Rooted",
  moved: "Moved",
  to_veg: "To veg",
  flipped: "Flipped",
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
  zoneName?: string;
  lossCount: number | null;
  notes: string | null;
  /** Why this event can't be voided, if it can't. */
  blocker?: string;
};

type Props = { batchId: string; events: VoidChoice[] };

/** A Fix a mistake button that lists the batch's events and voids the one picked. */
export function VoidEvent({ batchId, events }: Props) {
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
  return <VoidForm batchId={batchId} events={events} onClose={() => setIsOpen(false)} />;
}

function VoidForm({ batchId, events, onClose }: Props & { onClose: () => void }) {
  const [state, save, pending] = useActionState(
    async (_prev: VoidState, formData: FormData) => {
      const result = await voidEvent(formData);
      if (result.ok) onClose();
      return result;
    },
    initialState,
  );

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("batchId", batchId);
        startTransition(() => save(formData));
      }}
      className="mt-3 flex w-full flex-col gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800"
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Which event was a mistake?</legend>
        {events.map((event) => (
          <label key={event.id} className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name="eventId"
              value={event.id}
              required
              disabled={event.blocker !== undefined}
              className="mt-1"
            />
            <span className={event.blocker ? "text-zinc-500" : undefined}>
              {EVENT_NAMES[event.type]}
              {event.zoneName && ` to ${event.zoneName}`}
              {event.lossCount !== null &&
                ` of ${event.lossCount} ${event.lossCount === 1 ? "plant" : "plants"}`}
              {" · "}
              {event.occurredAt.toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
              {event.notes && (
                <span className="block whitespace-pre-wrap text-zinc-500">{event.notes}</span>
              )}
              {event.blocker && <span className="block text-xs">{event.blocker}</span>}
            </span>
          </label>
        ))}
      </fieldset>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Reason (optional)</span>
        <textarea name="notes" rows={2} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
      </label>

      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        The event stays saved but no longer counts. This can&apos;t be undone, but you can log the
        event again.
      </p>
      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Voiding…" : "Void event"}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}

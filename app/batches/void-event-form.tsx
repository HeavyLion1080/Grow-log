"use client";

import { startTransition, useActionState, useState } from "react";
import type { EventType } from "@/db/event-types";
import type { WeighedAs } from "@/db/weighed-as";
import { zoneName } from "../rooms/zone-names";
import {
  fixEventDate,
  fixMoveZone,
  fixWeight,
  voidEvent,
  type FixDateState,
  type FixZoneState,
} from "./actions";
import type { RoomOption } from "./batch-form";
import { BatchLink } from "./batch-links";
import { BatchNames } from "./batch-names";
import { isStart } from "./batch-status";
import { stillStartsStage, type StageStart } from "./day-counter";
import { EstimatedTag } from "./estimated-tag";
import { EVENT_NAMES } from "./event-names";
import { StepDateField } from "./existing-fields";
import { moveSavedOnStage } from "./existing-steps";
import { wetWeightText } from "./harvest-weight";
import { MAX_NOTES_LENGTH } from "./limits";
import { ZoneFields } from "./move-form";
import { formatDay, MovedStartNote } from "./moved-start-note";
import { popFix, type PopStart } from "./seed-pop";
import { deviceTimeZone } from "./use-today";
import { useWeighedAs, WeighedAsField, WeightField } from "./weight-fields";

/** What was wrong with the event. */
type Fix = "date" | "zone" | "weight" | "void";
const FIXES = [
  ["date", "Wrong date"],
  ["zone", "Wrong zone"],
  ["weight", "Wrong weight"],
  ["void", "Didn't happen"],
] as const;

/** `pickedFor` is what was picked in the form when it was sent, from pickedKey. */
type FixState = FixDateState & FixZoneState & { pickedFor?: string };
const initialState: FixState = {};
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

export type VoidChoice = {
  id: string;
  type: EventType;
  occurredAt: Date;
  /** The date is a guess. */
  isEstimated: boolean;
  /** Moves only: where it went. */
  zoneId: string | null;
  zoneName?: string;
  lossCount: number | null;
  /** Harvests only, if it was weighed. */
  weightGrams: number | null;
  weighedAs: WeighedAs | null;
  notes: string | null;
  /** Why this event can't be voided, if it can't. */
  voidBlocker?: string;
  /** Why this event can't get a new date, if it can't. */
  dateFixBlocker?: string;
  /** Why this event can't get another zone, if it can't. */
  zoneFixBlocker?: string;
  /** Why this event can't get another weight, if it can't. */
  weightFixBlocker?: string;
};

type Props = {
  batchId: string;
  events: VoidChoice[];
  rooms: RoomOption[];
  /** The event that started the current stage. Left out if the list shows no day count for it. */
  stageStart?: StageStart;
  /** When each batch of its seed pop was sown, if it came from one. */
  pop?: PopStart[];
  /** The batch was split, so it can't take new events. */
  isSplit?: boolean;
  /** The batch this one was split from, where its earlier events are. */
  splitFrom?: { id: string; label: string };
};

/** A Fix a mistake button that lists the batch's events, and fixes or voids the one picked. */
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
  rooms,
  stageStart,
  pop = [],
  isSplit = false,
  splitFrom,
  onClose,
}: Props & { onClose: () => void }) {
  const [fix, setFix] = useState<Fix>("date");
  const isDateFix = fix === "date";
  const [pickedId, setPickedId] = useState("");
  const [isPopTicked, setIsPopTicked] = useState(true);
  const [pickedZoneId, setPickedZoneId] = useState("");
  const [pickedWeighedAs, setPickedWeighedAs] = useState<WeighedAs>();
  const lastWeighedAs = useWeighedAs();
  // Most batches aren't harvested yet, so they don't need the choice.
  const fixes = FIXES.filter(
    ([value]) => value !== "weight" || events.some((e) => e.type === "harvested"),
  );
  const blockerOf = (e: VoidChoice) =>
    ({
      date: e.dateFixBlocker,
      zone: e.zoneFixBlocker,
      weight: e.weightFixBlocker,
      void: e.voidBlocker,
    })[fix];
  // Nothing is picked if switching to another fix blocked the event.
  const picked = events.find((e) => e.id === pickedId && !blockerOf(e));
  const isNote = picked?.type === "note";
  // Listed newest first. Moves stay locked after a split.
  const takesMove =
    picked && !isSplit && moveSavedOnStage(events.toReversed(), picked, deviceTimeZone());
  const wholePop =
    isDateFix && picked?.type === "sown" ? popFix(pop, batchId, deviceTimeZone()) : undefined;
  const isPopFix = wholePop !== undefined && isPopTicked;
  const pickedKey = [fix, picked?.id, fix === "zone" && pickedZoneId].join(" ");
  const [latest, save, pending] = useActionState(
    async (_prev: FixState, formData: FormData): Promise<FixState> => {
      const actions = {
        date: fixEventDate,
        zone: fixMoveZone,
        weight: fixWeight,
        void: voidEvent,
      };
      const action = actions[fix];
      const result: FixState = await action(formData);
      // Stay open if there's more to say than that it worked.
      if (result.ok && !result.startMovedTo && !result.popChanged && !result.hasLaterMove) onClose();
      return { ...result, pickedFor: pickedKey };
    },
    initialState,
  );
  // An error or warning is only about what was picked then.
  const state = latest.ok || latest.pickedFor === pickedKey ? latest : initialState;

  if (state.ok && state.hasLaterMove) {
    return (
      <div className="mt-3 flex w-full flex-col gap-2 text-sm">
        <p className="text-green-700">
          Zone changed. The current zone didn&apos;t change because this batch has a later move.
        </p>
        <button type="button" onClick={onClose} className="self-start underline">
          Close
        </button>
      </div>
    );
  }
  if (state.ok && (state.startMovedTo || state.popChanged)) {
    return (
      <div className="mt-3 flex w-full flex-col gap-2 text-sm">
        <p className="text-green-700">
          {state.popChanged
            ? `Sown date changed for ${state.popChanged} ${state.popChanged === 1 ? "batch" : "batches"}.`
            : "Date changed."}
        </p>
        {state.startMovedTo && <MovedStartNote movedTo={state.startMovedTo} />}
        <button type="button" onClick={onClose} className="self-start underline">
          Close
        </button>
      </div>
    );
  }

  const allZones = rooms.flatMap((room) =>
    room.tables.flatMap((table) =>
      table.zones.map((z) => ({
        id: z.id,
        roomId: room.id,
        name: zoneName(room.name, table.name, z.label),
      })),
    ),
  );

  function explanation() {
    if (fix === "zone") {
      return "The old move stays saved but no longer counts. The same move is logged with the right zone, and keeps its date and notes.";
    }
    if (fix === "weight") {
      return "The old harvest stays saved but no longer counts. The same harvest is logged with the right weight, and keeps its date and notes.";
    }
    if (fix === "void" && isNote) {
      return `The note stays saved under "Show fixed mistakes" on the batch's page. This can't be undone, but you can log it again${isSplit ? " on the new batches" : ""}.`;
    }
    if (fix === "void") {
      return isSplit
        ? "The event stays saved but no longer counts. This can't be undone. If it happened after the split, log it on the new batches."
        : "The event stays saved but no longer counts. This can't be undone, but you can log the event again.";
    }
    if (isPopFix) {
      return "The old events stay saved but no longer count. Each batch gets its sown event on the right date, along with its first move if that came right after it on the same day.";
    }
    if (picked && isStart(picked.type)) {
      return "The old event stays saved but no longer counts. The same event is logged on the right date, along with the batch's first move if that came right after it on the same day.";
    }
    const withMove = takesMove
      ? " The batch's move has no date of its own, so it goes along, unless that would put it on the other side of another move."
      : "";
    return `The old event stays saved but no longer counts. The same event is logged on the right date.${withMove}`;
  }

  function buttonText() {
    if (fix === "void" && isNote) return pending ? "Removing…" : "Remove note";
    if (fix === "void") return pending ? "Voiding…" : "Void event";
    if (pending) return "Saving…";
    if (state.warning) return "Change anyway";
    if (fix === "zone") return "Change zone";
    if (fix === "weight") return "Change weight";
    return isPopFix ? `Change date for ${wholePop.count} batches` : "Change date";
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
                onChange={() => {
                  setPickedId(event.id);
                  setPickedZoneId("");
                  setPickedWeighedAs(undefined);
                }}
                disabled={blocker !== undefined}
                className="mt-1"
              />
              <span className={blocker ? "text-zinc-500" : undefined}>
                {EVENT_NAMES[event.type]}
                {event.zoneName && ` to ${event.zoneName}`}
                {event.lossCount !== null &&
                  ` of ${event.lossCount} ${event.lossCount === 1 ? "plant" : "plants"}`}
                {event.weightGrams !== null && `: ${wetWeightText(event)}`}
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
          To fix an event from before the split, open <BatchLink {...splitFrom} />.
        </p>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">What was wrong?</legend>
        {fixes.map(([value, label]) => (
          <label key={value} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="fix"
              checked={fix === value}
              onChange={() => {
                setFix(value);
                // The zone picker starts over too.
                setPickedZoneId("");
              }}
            />
            {value === "void" && isNote ? "Remove note" : label}
          </label>
        ))}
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

      {fix === "zone" && picked && (
        <>
          <ZoneFields
            // Starts over in the room of the move that's picked.
            key={picked.id}
            rooms={rooms}
            startRoomId={allZones.find((z) => z.id === picked.zoneId)?.roomId}
            onZoneChange={setPickedZoneId}
          />
          {pickedZoneId && (
            <p className="text-sm">
              {picked.zoneName} to {allZones.find((z) => z.id === pickedZoneId)?.name}
            </p>
          )}
        </>
      )}

      {fix === "weight" && picked && (
        <>
          <WeightField
            // Starts over with the weight of the harvest that's picked.
            key={picked.id}
            label="Right wet weight in grams, all plants together"
            defaultValue={picked.weightGrams ?? undefined}
            isRequired
          />
          <WeighedAsField
            value={pickedWeighedAs ?? picked.weighedAs ?? lastWeighedAs}
            onChange={setPickedWeighedAs}
          />
        </>
      )}

      {wholePop && (
        <div className="flex flex-col gap-1 text-sm">
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              name="wholePop"
              checked={isPopTicked}
              onChange={(e) => setIsPopTicked(e.target.checked)}
              className="mt-1"
            />
            <span>
              Change {wholePop.staying > 0 ? `${wholePop.count} of the` : "all"} {wholePop.total}{" "}
              batches from this seed pop
              {wholePop.range && ` (#${wholePop.range.first} to #${wholePop.range.last})`}
            </span>
          </label>
          {isPopFix && wholePop.staying > 0 && (
            <p className="text-zinc-600 dark:text-zinc-400">
              {wholePop.staying === 1
                ? "1 batch has an exact sown date of its own and stays as it is."
                : `${wholePop.staying} batches have an exact sown date of their own and stay as they are.`}
            </p>
          )}
          {isPopFix && wholePop.otherGuesses > 0 && (
            <p className="text-zinc-600 dark:text-zinc-400">
              Includes {wholePop.otherGuesses} with a guessed sown date on another day.
            </p>
          )}
        </div>
      )}

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Reason (optional)</span>
        <textarea name="notes" rows={2} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
      </label>

      <p className="text-sm text-zinc-600 dark:text-zinc-400">{explanation()}</p>
      {state.error && !pending && (isPopFix || !state.blocked) && (
        <div className="flex flex-col gap-1 text-sm text-red-600">
          <p>{state.error}</p>
          {[...new Set(state.blocked?.map((b) => b.reason))].map((reason) => (
            <p key={reason}>
              {reason}{" "}
              <BatchNames batches={(state.blocked ?? []).filter((b) => b.reason === reason)} />
            </p>
          ))}
          {state.blocked && (
            <p>
              Fix the dates on those first
              {state.blocked.some((b) => b.id === batchId)
                ? "."
                : ", or untick the seed pop to change only this batch."}
            </p>
          )}
        </div>
      )}
      {state.warning && !pending && (
        <p className="text-sm text-amber-700 dark:text-amber-500">
          {state.warning} Check the {isDateFix ? "date" : "zone"}, or change it anyway.
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {buttonText()}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}

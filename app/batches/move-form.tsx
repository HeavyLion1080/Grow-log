"use client";

import { startTransition, useActionState, useState } from "react";
import { moveBatch, type MoveBatchState } from "./actions";
import type { RoomOption } from "./batch-form";
import { pageHarvestQuestion, type Harvestable } from "./harvest";
import {
  addHarvestAnswer,
  HarvestAnswers,
  HarvestQuestionText,
  isHarvestWeightChange,
  keepEnterFromAnswering,
} from "./harvest-question";
import { MAX_NOTES_LENGTH } from "./limits";
import { MovedStartNote } from "./moved-start-note";
import { TestDatabaseNote } from "./test-database";
import { deviceTimeZone, useToday } from "./use-today";
import { ZoneOptions } from "./zone-options";

const initialState: MoveBatchState = {};
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/**
 * A Move button that opens the form. Closing the form clears it. `harvestable` is set while the
 * batch is in flower with plants left, so the form can ask about the harvest before Save (T210).
 */
export function MoveBatch({
  batchId,
  rooms,
  harvestable,
}: {
  batchId: string;
  rooms: RoomOption[];
  harvestable?: Harvestable;
}) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="mt-2 min-h-12 rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
      >
        Move
      </button>
    );
  }
  return (
    <MoveForm
      batchId={batchId}
      rooms={rooms}
      harvestable={harvestable}
      onClose={() => setIsOpen(false)}
    />
  );
}

function MoveForm({
  batchId,
  rooms,
  harvestable,
  onClose,
}: {
  batchId: string;
  rooms: RoomOption[];
  harvestable?: Harvestable;
  onClose: () => void;
}) {
  const [state, save, pending] = useActionState(
    async (_prev: MoveBatchState, formData: FormData) => {
      const result = await moveBatch(formData);
      // Stay open if a later move still decides the location, to say why the zone didn't change,
      // or if the start moved back, to say so.
      if (result.ok && !result.hasLaterMove && !result.startMovedTo) onClose();
      return result;
    },
    initialState,
  );

  // The server's question, after Save: anything changed in the form since takes it away.
  const [changedAfter, setChangedAfter] = useState<MoveBatchState>();
  const serverQuestion = changedAfter === state ? undefined : state.askHarvest;
  // The page's own question, as soon as a drying zone is picked (T210). Only the zone and date
  // change it, so typing notes doesn't take it away. If it goes, its weight box goes with it.
  const today = useToday();
  const [zoneId, setZoneId] = useState("");
  const [pickedDay, setPickedDay] = useState<string>();
  const roomType = rooms.find((r) => r.tables.some((t) => t.zones.some((z) => z.id === zoneId)))?.type;
  const pageQuestion = pageHarvestQuestion(
    batchId,
    harvestable,
    roomType,
    pickedDay ?? today,
    deviceTimeZone(),
  );
  // One question at a time: the server's, until the form changes, since it knows more.
  const question = serverQuestion ?? pageQuestion;

  if (state.ok && (state.hasLaterMove || state.startMovedTo)) {
    return (
      <div className="mt-3 flex w-full flex-col gap-2 text-sm">
        <p className="text-green-700">
          Move saved.
          {state.hasLaterMove &&
            " The current zone didn't change because this batch has a later move."}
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
        formData.set("timeZone", deviceTimeZone());
        addHarvestAnswer(formData, (e.nativeEvent as SubmitEvent).submitter, question);
        startTransition(() => save(formData));
      }}
      onChange={(e) => {
        if (!isHarvestWeightChange(e)) setChangedAfter(state);
      }}
      onKeyDown={(e) => keepEnterFromAnswering(e, question)}
      className="mt-3 flex w-full flex-col gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800"
    >
      <MoveFields rooms={rooms} onZoneChange={setZoneId} onDateChange={setPickedDay} />

      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}

      {question && <HarvestQuestionText question={question} />}

      <TestDatabaseNote />
      <div className="flex flex-wrap gap-2">
        {question ? (
          <HarvestAnswers isMany={false} disabled={pending} />
        ) : (
          <button
            type="submit"
            disabled={pending}
            className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {pending ? "Moving…" : "Move batch"}
          </button>
        )}
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Room, zone, date and notes. Also used by the form that moves several batches. */
export function MoveFields({
  rooms,
  onZoneChange,
  onDateChange,
}: {
  rooms: RoomOption[];
  /** Gets the zone's ID, or "" if changing the room cleared it. */
  onZoneChange?: (zoneId: string) => void;
  onDateChange?: (day: string) => void;
}) {
  const [pickedDate, setPickedDate] = useState<string>();
  const today = useToday();

  return (
    <>
      <ZoneFields rooms={rooms} onZoneChange={onZoneChange} />

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Date moved</span>
        <input
          name="date"
          type="date"
          required
          max={today || undefined}
          value={pickedDate ?? today}
          onChange={(e) => {
            setPickedDate(e.target.value);
            onDateChange?.(e.target.value);
          }}
          className={`${inputClass} self-start`}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Notes (optional)</span>
        <textarea name="notes" rows={2} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
      </label>
    </>
  );
}

/** Room, then a zone in it. Also used to fix the zone of a move. */
export function ZoneFields({
  rooms,
  startRoomId = "",
  onZoneChange,
}: {
  rooms: RoomOption[];
  /** The room that's picked at first. */
  startRoomId?: string;
  /** Gets the zone's ID, or "" if changing the room cleared it. */
  onZoneChange?: (zoneId: string) => void;
}) {
  const [roomId, setRoomId] = useState(startRoomId);
  const room = rooms.find((r) => r.id === roomId);

  return (
    <>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Room</span>
        <select
          required
          value={roomId}
          onChange={(e) => {
            setRoomId(e.target.value);
            onZoneChange?.("");
          }}
          className={inputClass}
        >
          <option value="">Pick a room</option>
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Zone</span>
        {/* Keyed so changing the room clears the zone. */}
        <select
          key={roomId}
          name="zoneId"
          required
          disabled={!roomId}
          onChange={(e) => onZoneChange?.(e.target.value)}
          className={inputClass}
        >
          <option value="">{roomId ? "Pick a zone" : "Pick a room first"}</option>
          {room && <ZoneOptions rooms={[room]} />}
        </select>
      </label>
    </>
  );
}

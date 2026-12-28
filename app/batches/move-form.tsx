"use client";

import { TaggedQuestion } from "../plants/tagged-question";
import { SprayWarning } from "../programs/spray-views";
import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { moveBatch, type MoveBatchState } from "./actions";
import type { RoomOption } from "./batch-form";
import { guessedFlowerLater, pageHarvestQuestion, type Harvestable } from "./harvest";
import {
  addHarvestAnswer,
  GuessedFlowerNote,
  HarvestAnswers,
  HarvestQuestionText,
  isHarvestWeightChange,
  keepEnterFromAnswering,
  SeveralButton,
} from "./harvest-question";
import { MAX_NOTES_LENGTH } from "./limits";
import { pollenAhead } from "./pollen";
import { PollenAheadNote } from "./pollen-ahead";
import { MovedStartNote } from "./moved-start-note";
import { useSeveralStart } from "./several-start";
import { TestDatabaseNote } from "./test-database";
import { deviceTimeZone, useToday } from "./use-today";
import { ZonePick } from "./zone-pick";
import type { MovingBatch } from "./zone-use";
import { useZoneUse } from "./zone-use-provider";

type Mover = Omit<MovingBatch, "id">;

const initialState: MoveBatchState = {};
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/**
 * A Move button that opens the form. Closing the form clears it. `harvestable` is set while the
 * batch is in flower with plants left, so the form can ask about the harvest before Save (T210).
 */
export function MoveBatch({
  batchId,
  batch,
  rooms,
  harvestable,
  offersSeveral = false,
}: {
  batchId: string;
  /** Its name and `pollenMarks`, to say what a male would be put next to (T294). */
  batch: Mover;
  rooms: RoomOption[];
  harvestable?: Harvestable;
  /** There's another current batch, so Move several would list one. */
  offersSeveral?: boolean;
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
      batch={batch}
      rooms={rooms}
      harvestable={harvestable}
      offersSeveral={offersSeveral}
      onClose={() => setIsOpen(false)}
    />
  );
}

function MoveForm({
  batchId,
  batch,
  rooms,
  harvestable,
  offersSeveral,
  onClose,
}: {
  batchId: string;
  batch: Mover;
  rooms: RoomOption[];
  harvestable?: Harvestable;
  offersSeveral: boolean;
  onClose: () => void;
}) {
  const [state, save, pending] = useSaveAction(
    async (_prev: MoveBatchState, formData: FormData) => {
      const result = await moveBatch(formData);
      // Stay open if a later move still decides the location, to say why the zone didn't change,
      // or if the start moved back, to say so.
      if (result.ok && !result.hasLaterMove && !result.startMovedTo) onClose();
      return result;
    },
    initialState,
    (s) => s.ok === true,
  );

  const use = useZoneUse() ?? {};
  const startSeveral = useSeveralStart();
  // The server's question, after Save: anything changed in the form since takes it away.
  const [changedAfter, setChangedAfter] = useState<MoveBatchState>();
  const serverQuestion = changedAfter === state ? undefined : state.askHarvest;
  // The page's own question, as soon as a drying zone is picked (T210). Only the zone and date
  // change it, so typing notes doesn't take it away. If it goes, its weight box goes with it.
  const today = useToday();
  const [zoneId, setZoneId] = useState("");
  const [pickedDay, setPickedDay] = useState<string>();
  const roomType = roomTypeOf(rooms, zoneId);
  const day = pickedDay ?? today;
  const pageQuestion = pageHarvestQuestion(batchId, harvestable, roomType, day, deviceTimeZone());
  const guessedLater = guessedFlowerLater(harvestable, roomType, day, deviceTimeZone());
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
      {offersSeveral && (
        <SeveralButton
          label="Move several"
          weightName="harvestWeight"
          disabled={pending}
          onGo={(formData) => {
            onClose();
            startSeveral({
              kind: "move",
              batchIds: [batchId],
              zoneId,
              day: pickedDay,
              notes: String(formData.get("notes") ?? ""),
            });
          }}
        />
      )}

      <MoveFields rooms={rooms} hereBatchId={batchId} onZoneChange={setZoneId} onDateChange={setPickedDay} />
      {/* Always there, so a screen reader says it once it's filled in. */}
      <div role="status" className="empty:-mt-3">
        <PollenAheadNote found={pollenAhead(use, rooms, zoneId, [{ ...batch, id: batchId }])} />
      </div>

      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}

      {question && <HarvestQuestionText question={question} />}
      {question && <SprayWarning batchIds={[batchId]} day={pickedDay} />}
      {question && <TaggedQuestion batchIds={[batchId]} day={pickedDay} />}
      {guessedLater && <GuessedFlowerNote startedAt={guessedLater} />}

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

/** The type of the room a zone is in, or undefined while none is picked. */
export function roomTypeOf(rooms: RoomOption[], zoneId: string): RoomOption["type"] | undefined {
  return rooms.find((r) => r.tables.some((t) => t.zones.some((z) => z.id === zoneId)))?.type;
}

/** Zone, date and notes. Also used by the form that moves several batches. */
export function MoveFields({
  rooms,
  hereBatchId,
  start,
  onZoneChange,
  onDateChange,
}: {
  rooms: RoomOption[];
  /** The one batch being moved, so its own zone says "here now". */
  hereBatchId?: string;
  /** What's filled in at first. */
  start?: { zoneId?: string; day?: string; notes?: string };
  /** Gets the zone's ID, or "" if looking for another one cleared it. */
  onZoneChange?: (zoneId: string) => void;
  onDateChange?: (day: string) => void;
}) {
  const [zoneId, setZoneId] = useState(start?.zoneId ?? "");
  const [pickedDate, setPickedDate] = useState(start?.day);
  const today = useToday();

  return (
    <>
      <ZonePick
        label="Zone"
        name="zoneId"
        rooms={rooms}
        value={zoneId}
        hereBatchId={hereBatchId}
        onPick={(picked) => {
          setZoneId(picked);
          onZoneChange?.(picked);
        }}
      />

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
        <textarea name="notes" defaultValue={start?.notes} rows={2} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
      </label>
    </>
  );
}

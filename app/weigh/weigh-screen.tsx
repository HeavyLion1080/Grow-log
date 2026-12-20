"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { fixWeight, logEvent, voidEvent, type LogEventState } from "../batches/actions";
import { EVENT_NAMES } from "../batches/event-names";
import { StageDay } from "../batches/stage-day";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { DEFAULT_WEIGHED_AS, WEIGHED_AS_NAMES, type WeighedAs } from "@/db/weighed-as";
import { tagClass } from "../batches/tag-class";
import { MAX_NOTES_LENGTH } from "../batches/limits";
import { WeighedAsSelect } from "../batches/weight-input";
import { formatGrams, type WeightType } from "../batches/weights";
import { weighRooms, type WeighBatch, type WeighRow, type ZonePlace } from "./weigh-rows";

const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";
const submitClass =
  "min-h-11 rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900";
const choiceClass =
  "min-h-11 rounded border border-zinc-300 px-3 py-1 text-sm aria-pressed:bg-zinc-900 aria-pressed:text-white dark:border-zinc-700 dark:aria-pressed:bg-zinc-100 dark:aria-pressed:text-zinc-900";

type Batch = WeighBatch & {
  plantCount: number;
  stageStartedAt?: Date;
  isStageStartEstimated: boolean;
};

const STEPS: { step: WeightType; name: string; weight: string; done: string }[] = [
  { step: "harvested", name: "Harvest", weight: "Wet weight", done: "Harvested" },
  { step: "dry_done", name: "Dry done", weight: "Dry weight", done: "Dry done" },
];

/** Puts the cursor in the next row's weight box, so the next plant can go on the scale. */
function focusNext(batchId: string) {
  const boxes = [...document.querySelectorAll<HTMLInputElement>("input[data-weigh]")];
  const i = boxes.findIndex((box) => box.dataset.weigh === batchId);
  boxes[i + 1]?.focus();
}

export function WeighScreen({
  batches,
  places,
  roomOrder,
  isTestDatabase,
}: {
  batches: Batch[];
  places: [string, ZonePlace][];
  roomOrder: string[];
  isTestDatabase: boolean;
}) {
  const [step, setStep] = useState<WeightType>("harvested");
  const [pickedDate, setPickedDate] = useState<string>();
  const [pickedRoomId, setPickedRoomId] = useState<string>();
  // Set once for the whole harvest, so a normal one takes no extra taps.
  const [weighedAs, setWeighedAs] = useState<WeighedAs>(DEFAULT_WEIGHED_AS);
  // Empty on the server, which doesn't know the device's day or time zone.
  const today = useToday();
  if (!today) return <p className="text-zinc-500">Loading batches…</p>;

  const day = pickedDate ?? today;
  const names = STEPS.find((s) => s.step === step)!;
  const placeMap = new Map(places);
  const rooms = weighRooms(batches, placeMap, roomOrder, {
    step,
    day,
    timeZone: deviceTimeZone(),
  });
  const room = rooms.find((r) => r.id === pickedRoomId) ?? (rooms.length === 1 ? rooms[0] : undefined);
  const left = (rows: WeighRow[]) => rows.filter((r) => r.status !== "done").length;

  return (
    <div className="flex flex-col gap-6">
      <div role="group" aria-label="What to weigh" className="flex flex-wrap gap-2">
        {STEPS.map((s) => (
          <button
            key={s.step}
            type="button"
            aria-pressed={step === s.step}
            onClick={() => {
              setStep(s.step);
              setPickedRoomId(undefined);
            }}
            className={choiceClass}
          >
            {s.name}
          </button>
        ))}
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{names.done} on</span>
        <input
          type="date"
          required
          max={today}
          value={day}
          onChange={(e) => setPickedDate(e.target.value || undefined)}
          className={`${inputClass} self-start`}
        />
      </label>

      {step === "harvested" && (
        <div className="self-start">
          <WeighedAsSelect value={weighedAs} onChange={setWeighedAs} />
        </div>
      )}
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Weighing in a bin? Zero the scale with the empty bin on it first.
      </p>

      {rooms.length === 0 ? (
        <p className="text-zinc-500">
          {step === "harvested"
            ? "No batches in flower right now."
            : "No batches drying right now."}{" "}
          <Link href="/" className="underline">
            Back home
          </Link>
        </p>
      ) : (
        <div role="group" aria-label="Room" className="flex flex-wrap gap-2">
          {rooms.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={r.id === room?.id}
              onClick={() => setPickedRoomId(r.id)}
              className={choiceClass}
            >
              {r.name} ({left(r.rows)} left)
            </button>
          ))}
        </div>
      )}

      {room && (
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {room.rows.map((row) => (
            <li key={`${row.batch.id} ${row.status} ${"event" in row ? row.event.id : ""}`} className="py-3">
              <RowItem
                row={row}
                step={step}
                day={day}
                zone={row.batch.zoneId ? placeMap.get(row.batch.zoneId) : undefined}
                names={names}
                weighedAs={weighedAs}
                isTestDatabase={isTestDatabase}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const initialState: LogEventState = {};

function RowItem({
  row,
  step,
  day,
  zone,
  names,
  weighedAs,
  isTestDatabase,
}: {
  row: WeighRow<Batch>;
  step: WeightType;
  day: string;
  zone?: ZonePlace;
  names: (typeof STEPS)[number];
  weighedAs: WeighedAs;
  isTestDatabase: boolean;
}) {
  const { batch } = row;
  const [isUndoing, setIsUndoing] = useState(false);
  const [hasNote, setHasNote] = useState(false);
  const [state, save, pending] = useActionState(
    async (_prev: LogEventState, formData: FormData): Promise<LogEventState> => {
      const result =
        row.status === "to weigh"
          ? await logEvent(formData)
          : row.status === "no weight"
            ? await fixWeight(formData)
            : await voidEvent(formData);
      if (result.ok && row.status !== "done") focusNext(batch.id);
      return result;
    },
    initialState,
  );

  const heading = (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <Link href={`/batches/${batch.id}`} className="font-medium underline">
          {batch.name}
        </Link>
        <span className="text-sm text-zinc-500">{batch.label}</span>
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {zone ? `${zone.tableName} · ${zone.label}` : "No zone yet"} · {batch.plantCount}{" "}
        {batch.plantCount === 1 ? "plant" : "plants"} ·{" "}
        <StageDay
          stage={batch.stage}
          startedAt={batch.stageStartedAt}
          isEstimated={batch.isStageStartEstimated}
        />
      </p>
    </div>
  );

  const send = (formData: FormData) => {
    formData.set("batchId", batch.id);
    if ("event" in row) formData.set("eventId", row.event.id);
    formData.set("type", step);
    formData.set("date", day);
    formData.set("timeZone", deviceTimeZone());
    formData.set("weighScreen", "on");
    formData.set("weighedAs", weighedAs);
    // Sends back the warning that was on screen, so a different one still gets shown.
    formData.set("acceptedWarning", state.warning ?? "");
    startTransition(() => save(formData));
  };

  if (row.status === "done") {
    return (
      <div className="flex flex-col gap-2">
        {heading}
        <p className="text-sm">
          <span className="text-green-700">
            {EVENT_NAMES[step]} · {formatGrams(row.event.weightGrams ?? 0)}
          </span>{" "}
          {row.event.weighedAs && (
            <span className={tagClass}>{WEIGHED_AS_NAMES[row.event.weighedAs]}</span>
          )}{" "}
          {!isUndoing ? (
            <button type="button" onClick={() => setIsUndoing(true)} className="underline">
              Undo {step === "harvested" ? "harvest" : "dry done"}
            </button>
          ) : (
            <>
              The weight goes too.{" "}
              <button
                type="button"
                disabled={pending}
                onClick={() => send(new FormData())}
                className="underline"
              >
                {pending ? "Undoing…" : `Yes, undo the ${step === "harvested" ? "harvest" : "dry done"}`}
              </button>{" "}
              <button type="button" onClick={() => setIsUndoing(false)} className="underline">
                No
              </button>
            </>
          )}
        </p>
        {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      </div>
    );
  }

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        send(new FormData(e.currentTarget));
      }}
      className="flex flex-col gap-2"
    >
      {heading}
      {row.status === "no weight" && (
        <p className="text-sm text-amber-700 dark:text-amber-500">
          {names.done} with no weight. Add it here.
        </p>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">{names.weight}, g</span>
          <input
            name="weight"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            required
            data-weigh={batch.id}
            className={`${inputClass} w-32`}
          />
        </label>
        <button type="submit" disabled={pending} className={submitClass}>
          {pending ? "Saving…" : state.warning ? "Save anyway" : "Save"}
        </button>
        {/* A new harvest only: a weight added later keeps the notes it was saved with. */}
        {row.status === "to weigh" && !hasNote && (
          <button type="button" onClick={() => setHasNote(true)} className="min-h-11 text-sm underline">
            Add note
          </button>
        )}
      </div>
      {hasNote && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Notes (optional)</span>
          <textarea name="notes" rows={2} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
        </label>
      )}
      {isTestDatabase && <p className="text-xs text-amber-700">Test database</p>}
      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      {state.warning && !pending && (
        <p className="text-sm text-amber-700 dark:text-amber-500">
          {state.warning} Check the date, or save it anyway.
        </p>
      )}
    </form>
  );
}

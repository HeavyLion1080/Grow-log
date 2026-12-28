"use client";

import { SprayWarning } from "@/app/programs/spray-views";
import Link from "next/link";
import { TaggedQuestion } from "../plants/tagged-question";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { orNoAnswer } from "../save-form";
import { fixWeight, logEvent, voidEvent, type LogEventState } from "../batches/actions";
import { EVENT_NAMES } from "../batches/event-names";
import { StageDay } from "../batches/stage-day";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { WEIGHED_AS_NAMES, type WeighedAs } from "@/db/weighed-as";
import { useDefaultWeighedAs } from "../batches/weighed-as-default";
import { tagClass } from "../batches/tag-class";
import { MAX_NOTES_LENGTH } from "../batches/limits";
import { HarvestFor, OuncesHint, WeighedAsSelect } from "../batches/weight-input";
import { formatGrams, isWeightType } from "../batches/weights";
import { formatHeight } from "../batches/growth";
import { formatDay } from "../batches/format-day";
import { JUDGED_BY, type JudgedBy } from "@/db/see-and-do";
import {
  leftToWeigh,
  openingStep,
  weighRooms,
  type WeighBatch,
  type WeighRow,
  type WeighStep,
  type ZonePlace,
} from "./weigh-rows";
import { tapLinkClass } from "../tap-size";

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

/** `box` is the name logEvent reads the number by. */
const STEPS: { step: WeighStep; name: string; weight: string; done: string; box: string; undo: string; none: string }[] = [
  { step: "harvested", name: "Harvest", weight: "Wet weight, g", done: "Harvested", box: "weight", undo: "harvest", none: "No batches in flower right now." },
  { step: "dry_done", name: "Dry done", weight: "Dry weight, g", done: "Dry done", box: "weight", undo: "dry done", none: "No batches drying right now." },
  { step: "trimmed", name: "Trimmed", weight: "Trimmed flower, g", done: "Trimmed", box: "dryWeight", undo: "trimmed weight", none: "Nothing dried is waiting for a trimmed weight." },
  { step: "height", name: "Height", weight: "Height, inches", done: "Measured", box: "height", undo: "height", none: "No plants in veg or flower right now." },
];

/**
 * Moves the cursor to the next row's weight box, so the next plant can go on the scale. Saves
 * nothing. On the last box it closes the keyboard.
 */
function focusNext(box: HTMLInputElement) {
  const boxes = [...document.querySelectorAll<HTMLInputElement>("input[data-weigh]")];
  const next = boxes[boxes.indexOf(box) + 1];
  if (next) next.focus();
  else box.blur();
}

/** What one row's save did, for Save all. */
type Saved = "saved" | "not saved";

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
  const [step, setStep] = useState<WeighStep>("harvested");
  const [judgedBy, setJudgedBy] = useState<JudgedBy | "">("");
  const toWeigh = {
    harvested: leftToWeigh(batches, "harvested"),
    dry_done: leftToWeigh(batches, "dry_done"),
  };
  // A step or room the grower tapped.
  const [isTapped, setIsTapped] = useState(false);
  // Picked once per visit (T196), in an effect since Next keeps the page (T208). Never over what
  // the grower tapped, or over a typed weight: its row would go, and the weight with it.
  const pickOpeningStep = useEffectEvent(() => {
    const boxes = [...document.querySelectorAll<HTMLInputElement>("input[data-weigh]")];
    if (!isTapped && !boxes.some((b) => b.value.trim())) setStep(openingStep(toWeigh));
  });
  useEffect(() => {
    queueMicrotask(() => pickOpeningStep());
  }, []);
  // Plants cut in two goes, e.g. the tops first (T82).
  const [withHarvested, setWithHarvested] = useState(false);
  const [pickedDate, setPickedDate] = useState<string>();
  const [pickedRoomId, setPickedRoomId] = useState<string>();
  // Set once for the whole harvest, so a normal one takes no extra taps.
  // Starts on the grower's default (T80).
  const usual = useDefaultWeighedAs();
  const [pickedWeighedAs, setWeighedAs] = useState<WeighedAs>();
  const weighedAs = pickedWeighedAs ?? usual;
  const [isFrozen, setIsFrozen] = useState(false);
  // Each row with a weight box hands in its save, so Save all can run them one after another.
  const savers = useRef(new Map<string, () => Promise<Saved>>());
  // The rows with a weight typed in, so Save all knows how many there are.
  const [typed, setTyped] = useState<ReadonlySet<string>>(new Set());
  const [isSavingAll, setIsSavingAll] = useState(false);
  const [savedAll, setSavedAll] = useState<{ saved: number; notSaved: number }>();
  // The same function on every render, since rows clear their entry when it changes.
  const onTyped = useCallback((batchId: string, hasWeight: boolean) => {
    setTyped((before) => {
      if (before.has(batchId) === hasWeight) return before;
      const after = new Set(before);
      if (hasWeight) after.add(batchId);
      else after.delete(batchId);
      return after;
    });
  }, []);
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
    withHarvested,
  });
  const hasHarvested = batches.some((b) => (b.stage === "Drying" || b.stage === "Frozen") && b.harvests.length > 0);
  const room = rooms.find((r) => r.id === pickedRoomId) ?? (rooms.length === 1 ? rooms[0] : undefined);
  const left = (rows: WeighRow[]) => rows.filter((r) => r.status !== "done" && !("earlier" in r && r.earlier)).length;
  const toSave = (room?.rows ?? []).filter((r) => r.status !== "done" && typed.has(r.batch.id));

  /** Saves every typed weight in this room, one row at a time. A row that fails keeps its weight. */
  async function saveAll() {
    setIsSavingAll(true);
    setSavedAll(undefined);
    let saved = 0;
    let notSaved = 0;
    for (const row of toSave) {
      const save = savers.current.get(row.batch.id);
      if (!save) continue;
      if ((await save()) === "saved") saved++;
      else notSaved++;
    }
    setIsSavingAll(false);
    setSavedAll({ saved, notSaved });
  }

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
              setSavedAll(undefined);
              setIsTapped(true);
              setPickedRoomId(undefined);
            }}
            className={choiceClass}
          >
            {s.name}
            {isWeightType(s.step) && toWeigh[s.step] > 0 && ` (${toWeigh[s.step]})`}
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
        <>
          <HarvestFor value={isFrozen} onChange={setIsFrozen} />
          <div className="self-start">
            <WeighedAsSelect value={weighedAs} onChange={setWeighedAs} />
          </div>
        </>
      )}
      {step === "harvested" && hasHarvested && (
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={withHarvested} onChange={(e) => setWithHarvested(e.target.checked)} />
          List plants that were cut before too, to weigh the rest of them
        </label>
      )}
      {step === "dry_done" && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">How did you judge it? (optional)</span>
          <select value={judgedBy} onChange={(e) => setJudgedBy(e.target.value as typeof judgedBy)} className={`${inputClass} self-start`}>
            <option value="">Not saved</option>
            {Object.entries(JUDGED_BY).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {step === "trimmed" && "Dried over 60 days ago isn't listed: log that on the batch's own page. "}
        {step === "height"
          ? "How tall most of the batch is, from the pot to the top."
          : "Weighing in a bin? Zero the scale with the empty bin on it first."}
      </p>

      {rooms.length === 0 ? (
        <p className="text-zinc-500">
          {names.none}{" "}
          <Link href="/" className={tapLinkClass}>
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
              onClick={() => {
                setPickedRoomId(r.id);
                setIsTapped(true);
              }}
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
            // The step too: a number typed for one is never another one's.
            <li key={`${step} ${row.batch.id} ${row.status} ${"event" in row ? row.event.id : ""}`} className="py-3">
              <RowItem
                row={row}
                step={step}
                day={day}
                zone={row.batch.zoneId ? placeMap.get(row.batch.zoneId) : undefined}
                names={names}
                weighedAs={weighedAs}
                isFrozen={isFrozen}
                judgedBy={judgedBy}
                isTestDatabase={isTestDatabase}
                isSavingAll={isSavingAll}
                onTyped={onTyped}
                savers={savers}
              />
            </li>
          ))}
        </ul>
      )}

      {room && room.rows.some((r) => r.status !== "done") && (
        // Stays at the bottom of the screen, so it's in reach from any row.
        <div className="sticky bottom-0 -mx-6 flex flex-col gap-1 border-t border-zinc-200 bg-white px-6 py-3 dark:border-zinc-800 dark:bg-black">
          <button
            type="button"
            disabled={isSavingAll || toSave.length === 0}
            onClick={saveAll}
            className={`${submitClass} self-start`}
          >
            {isSavingAll
              ? "Saving…"
              : toSave.length === 0
                ? "Save all"
                : `Save all (${toSave.length})`}
          </button>
          {savedAll && !isSavingAll && (
            <p className="text-sm" role="status">
              {savedAll.saved} saved.
              {savedAll.notSaved > 0 && (
                <span className="text-red-600">
                  {" "}
                  {savedAll.notSaved} not saved: see the {savedAll.notSaved === 1 ? "row" : "rows"} with a
                  message.
                </span>
              )}
            </p>
          )}
          {isTestDatabase && <p className="text-xs text-amber-700">Test database</p>}
        </div>
      )}
    </div>
  );
}

function RowItem({
  row,
  step,
  day,
  zone,
  names,
  weighedAs,
  isFrozen,
  judgedBy,
  isTestDatabase,
  isSavingAll,
  onTyped,
  savers,
}: {
  row: WeighRow<Batch>;
  step: WeighStep;
  day: string;
  zone?: ZonePlace;
  names: (typeof STEPS)[number];
  weighedAs: WeighedAs;
  /** Cut for hash, so it goes in the freezer fresh (T127). */
  isFrozen: boolean;
  judgedBy: JudgedBy | "";
  isTestDatabase: boolean;
  isSavingAll: boolean;
  onTyped: (batchId: string, hasWeight: boolean) => void;
  savers: { current: Map<string, () => Promise<Saved>> };
}) {
  const { batch } = row;
  const formRef = useRef<HTMLFormElement>(null);
  const [isUndoing, setIsUndoing] = useState(false);
  const [hasNote, setHasNote] = useState(false);
  // What is typed in the weight box, for its ounces (T83).
  const [typed, setTyped] = useState("");
  const [state, setState] = useState<LogEventState>({});
  const [pending, setPending] = useState(false);
  const [hasTrim, setHasTrim] = useState(false);
  // A trimmed weight or a height can be there more than once, so a second try is told apart by its ID (T328).
  const saveId = useRef<string>(undefined);
  const pistilsId = useRef<string>(undefined);
  const [isShowing, setHasPistils] = useState(false);
  const hasPistils = isShowing && batch.canShowPistils === true;

  /** Sends this row: a new weight, a weight for an event saved without one, or an undo. */
  async function send(formData: FormData): Promise<Saved> {
    // Its own event, first, so a height that's refused can be fixed and sent again without it.
    if (formData.get("pistils") === "on") {
      const pistils = new FormData();
      for (const [name, value] of Object.entries({ batchId: batch.id, type: "first_pistils", date: day, timeZone: deviceTimeZone(), saveId: (pistilsId.current ??= crypto.randomUUID()), acceptedWarning: state.warning ?? "" })) pistils.set(name, value);
      setPending(true);
      const result: LogEventState = await orNoAnswer(() => logEvent(pistils), true);
      setPending(false);
      // Next keeps a page that was left: without this, saving again would count as this save.
      if (result.ok) {
        pistilsId.current = undefined;
        setHasPistils(false);
      }
      if (!result.ok || !formData.get(names.box)) {
        setState(result);
        return result.ok ? "saved" : "not saved";
      }
    }
    formData.set("batchId", batch.id);
    if ("event" in row) formData.set("eventId", row.event.id);
    formData.set("type", step);
    formData.set("date", day);
    formData.set("timeZone", deviceTimeZone());
    if (isWeightType(step)) {
      formData.set("weighScreen", "on");
      formData.set("weighedAs", weighedAs);
      if (isFrozen) formData.set("harvestFor", "frozen");
      formData.set("judgedBy", judgedBy);
      // How many it had when this page loaded, so one saved on another phone since is noticed (T82).
      formData.set("seenCount", String((step === "harvested" ? batch.harvests : batch.dryDones).length));
    } else {
      formData.set("saveId", (saveId.current ??= crypto.randomUUID()));
    }
    // Sends back the warning that was on screen, so a different one still gets shown.
    formData.set("acceptedWarning", state.warning ?? "");
    setPending(true);
    const action =
      row.status === "to weigh" ? logEvent : row.status === "no weight" ? fixWeight : voidEvent;
    const result: LogEventState = await orNoAnswer(() => action(formData), !isWeightType(step));
    if (result.ok) saveId.current = undefined;
    setState(result);
    setPending(false);
    return result.ok ? "saved" : "not saved";
  }

  const sendForm = () => (formRef.current ? send(new FormData(formRef.current)) : undefined);
  // Handed to Save all again after every render, so it sends what's on screen now.
  useEffect(() => {
    if (row.status === "done") return;
    const map = savers.current;
    map.set(batch.id, async () => (await sendForm()) ?? "not saved");
    return () => {
      map.delete(batch.id);
    };
  });
  // A row that's saved goes away, and its weight with it. Coming back to a page Next kept, the
  // weight is still in the box, so it counts again.
  useEffect(() => {
    const box = formRef.current?.querySelector<HTMLInputElement>("input[data-weigh]");
    onTyped(batch.id, Boolean(box?.value.trim()) || hasPistils);
    return () => onTyped(batch.id, false);
  }, [batch.id, onTyped, hasPistils]);

  const heading = (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <Link href={`/batches/${batch.id}`} className={`${tapLinkClass} font-medium`}>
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

  if (row.status === "done") {
    return (
      <div className="flex flex-col gap-2">
        {heading}
        {step === "harvested" && <TaggedQuestion batchIds={[batch.id]} day={day} openOnly />}
        <p className="text-sm">
          <span className="text-green-700">
            {EVENT_NAMES[step]} ·{" "}
            {step === "height" ? formatHeight(row.event.heightCm ?? 0) : formatGrams(row.event.weightGrams ?? 0)}
            {row.event.isMore && ", more to trim later"}
          </span>{" "}
          {row.event.weighedAs && (
            <span className={tagClass}>{WEIGHED_AS_NAMES[row.event.weighedAs]}</span>
          )}
        </p>
        {/* On their own line, wide apart, so a slip on the way to the next weight box misses them (T209). */}
        {!isUndoing ? (
          <button type="button" onClick={() => setIsUndoing(true)} className="self-start text-sm underline">
            Undo {names.undo}
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-x-8 text-sm">
            {isWeightType(step) && <span>The weight goes too.</span>}
            <button
              type="button"
              disabled={pending}
              onClick={() => send(new FormData())}
              className="underline"
            >
              {pending ? "Undoing…" : `Yes, undo the ${names.undo}`}
            </button>
            <button type="button" onClick={() => setIsUndoing(false)} className="px-3 underline">
              No
            </button>
          </div>
        )}
        {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        void sendForm();
      }}
      className="flex flex-col gap-2"
    >
      {heading}
      {step === "harvested" && <SprayWarning batchIds={[batch.id]} day={day} />}
      {step === "harvested" && <TaggedQuestion batchIds={[batch.id]} day={day} openOnly />}
      {row.status === "to weigh" && row.earlier && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Cut before on {formatDay(row.earlier.occurredAt)}
          {row.earlier.weightGrams !== null && `, ${formatGrams(row.earlier.weightGrams)}`}. Type only what you cut now: the page adds them up.
        </p>
      )}
      {row.status === "no weight" && (
        <p className="text-sm text-amber-700 dark:text-amber-500">
          {names.done} with no weight. Add it here.
        </p>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">{names.weight}</span>
          <input
            name={names.box}
            type="text"
            inputMode="decimal"
            enterKeyHint="next"
            autoComplete="off"
            required={!hasPistils}
            data-weigh={batch.id}
            onChange={(e) => {
              onTyped(batch.id, e.target.value.trim() !== "" || hasPistils);
              setTyped(e.target.value);
            }}
            onKeyDown={(e) => {
              // Enter goes to the next box and saves nothing: Save or Save all does.
              if (e.key !== "Enter") return;
              e.preventDefault();
              focusNext(e.currentTarget);
            }}
            className={`${inputClass} w-32`}
          />
        </label>
        <button type="submit" disabled={pending || isSavingAll} className={submitClass}>
          {pending ? "Saving…" : state.warning ? "Save anyway" : "Save"}
        </button>
        {/* A new harvest only: a weight added later keeps the notes it was saved with. */}
        {row.status === "to weigh" && !hasNote && (
          <button type="button" onClick={() => setHasNote(true)} className="min-h-11 text-sm underline">
            Add note
          </button>
        )}
      </div>
      {/* Under the row, so the boxes and buttons beside it stay in line. */}
      {step !== "height" && <OuncesHint typed={typed} />}
      {step === "height" && batch.canShowPistils && (
        <label className="flex min-h-11 items-center gap-2 self-start text-sm">
          <input type="checkbox" name="pistils" checked={hasPistils} onChange={(e) => setHasPistils(e.target.checked)} />
          Most plants show their first pistils
        </label>
      )}
      {step === "dry_done" && row.status === "to weigh" && (judgedBy === "water_activity" || judgedBy === "moisture_meter") && (
        <SmallBox name="meterReading" label={judgedBy === "water_activity" ? "Water activity, 0 to 1 (optional)" : "Moisture, % (optional)"} />
      )}
      {step === "trimmed" && (
        <>
          {hasTrim ? (
            <div className="flex flex-wrap gap-2">
              <SmallBox name="trim" label="Trim, g (optional)" />
              <SmallBox name="larf" label="Larf, g (optional)" />
            </div>
          ) : (
            <button type="button" onClick={() => setHasTrim(true)} className="self-start text-sm underline">
              Add trim and larf
            </button>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="moreToTrim" />
            There&apos;s more to trim later
          </label>
        </>
      )}
      {hasNote && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Notes (optional)</span>
          <textarea name="notes" rows={2} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
        </label>
      )}
      {isTestDatabase && <p className="text-xs text-amber-700">Test database</p>}
      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      {state.heightClash && !pending && (
        <p className="text-sm text-red-600">
          Not saved: it has a height of {formatHeight(state.heightClash.heightCm)} that day already. Open the batch to change it.
        </p>
      )}
      {state.warning && !pending && (
        <p className="text-sm text-amber-700 dark:text-amber-500">
          {state.warning} Check the date, or save it anyway.
        </p>
      )}
    </form>
  );
}

function SmallBox({ name, label }: { name: string; label: string }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">{label}</span>
      <input name={name} type="text" inputMode="decimal" autoComplete="off" className={`${inputClass} w-32`} />
    </label>
  );
}

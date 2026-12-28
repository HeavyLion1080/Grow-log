"use client";

import { useState, useTransition } from "react";
import { formatCalendarDay } from "../batches/format-day";
import { deviceTimeZone } from "../batches/use-today";
import { addDayRange, addReading, type ReadingState } from "./reading-actions";

type Mode = "spot" | "range";
/** What it's a reading of: a room's air, or a reservoir's water (T20). */
type Place = { roomId: string; reservoirId?: undefined } | { reservoirId: string; roomId?: undefined };

const pad = (n: number) => String(n).padStart(2, "0");
const localDay = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const newIds = () => ({
  spot: crypto.randomUUID(),
  low: crypto.randomUUID(),
  high: crypto.randomUUID(),
});

const inputClass =
  "rounded border border-zinc-300 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900";
const buttonClass =
  "rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";

/** An Add reading button that opens the form. Closing the form clears it. */
export function AddReading(place: Place) {
  const [isOpen, setIsOpen] = useState(false);
  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={`${buttonClass} self-start`}
      >
        Add reading
      </button>
    );
  }
  return <ReadingForm {...place} onClose={() => setIsOpen(false)} />;
}

function NumberField({
  name,
  label,
  unit,
}: {
  name: string;
  label: string;
  unit?: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <span className="flex items-center gap-1">
        <input
          name={name}
          inputMode="decimal"
          autoComplete="off"
          className={`${inputClass} w-24`}
        />
        {unit}
      </span>
    </label>
  );
}

/**
 * Takes what the meter shows now, or a day's low and high from a controller's history. Stays
 * open after a save, so several can be typed in a row. Opened by a click, so "now" is the device's.
 */
function ReadingForm({
  roomId,
  reservoirId,
  onClose,
}: Place & { onClose: () => void }) {
  const [mode, setMode] = useState<Mode>("spot");
  // When the date and time boxes were filled in. Moves on after every save.
  const [now, setNow] = useState(() => new Date());
  // One ID per reading, kept until it saves, so sending it again after a lost connection saves it
  // once. A value changed after an error gets new IDs, so a changed reading is never taken as saved.
  const [ids, setIds] = useState(newIds);
  const [state, setState] = useState<ReadingState & { saved?: string }>({});
  const [pending, startTransition] = useTransition();

  function submit(form: HTMLFormElement) {
    const data = new FormData(form);
    if (reservoirId !== undefined) data.set("reservoirId", reservoirId);
    else data.set("roomId", roomId);
    let save: () => Promise<ReadingState>;
    let saved: string;
    if (mode === "spot") {
      // Boxes left as they were filled in mean now, also if the form was left open for a while.
      const untouched =
        data.get("day") === localDay(now) &&
        data.get("time") === localTime(now);
      const takenAt = untouched
        ? new Date()
        : new Date(`${data.get("day")}T${data.get("time")}`);
      if (Number.isNaN(takenAt.getTime())) {
        setState({ error: "Pick a valid date and time." });
        return;
      }
      data.set("id", ids.spot);
      data.set("takenAt", takenAt.toISOString());
      save = () => addReading(data);
      saved = "Reading saved.";
    } else {
      data.set("lowId", ids.low);
      data.set("highId", ids.high);
      data.set("timeZone", deviceTimeZone());
      save = () => addDayRange(data);
      saved = `Low and high saved for ${formatCalendarDay(String(data.get("day")))}.`;
    }
    startTransition(async () => {
      try {
        const result = await save();
        if (result.ok) {
          setIds(newIds());
          setNow(new Date());
          for (const input of form.querySelectorAll<HTMLInputElement>(
            "input[inputmode=decimal]",
          )) {
            input.value = "";
          }
          setState({ saved });
        } else {
          setState(result);
        }
      } catch {
        // The connection dropped. What was typed stays, and trying again saves it once.
        setState({
          error: "Couldn't save. Check the connection and try again.",
        });
      }
    });
  }

  const tab = (value: Mode, label: string) => (
    <button
      type="button"
      onClick={() => {
        setMode(value);
        setState({});
      }}
      aria-pressed={mode === value}
      className={`${buttonClass} ${mode === value ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : ""}`}
    >
      {label}
    </button>
  );

  return (
    <form
      onChange={() => {
        if (state.error) setIds(newIds());
      }}
      onSubmit={(e) => {
        e.preventDefault();
        submit(e.currentTarget);
      }}
      className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
    >
      {!reservoirId && (
        <div className="flex flex-wrap gap-2">
          {tab("spot", "Reading")}
          {tab("range", "Day's low and high")}
        </div>
      )}

      {mode === "spot" ? (
        <>
          <p className="text-sm text-zinc-500">
            {reservoirId ? "Type what the tank reads now. Leave out what you didn't measure." : "Type what it reads now, not its min or max."}
          </p>
          <div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1 text-sm">
              Date
              <input
                key={now.getTime()}
                type="date"
                name="day"
                defaultValue={localDay(now)}
                max={localDay(now)}
                required
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Time
              <input
                key={now.getTime()}
                type="time"
                name="time"
                defaultValue={localTime(now)}
                required
                className={inputClass}
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-3">
            {reservoirId ? (
              <>
                <NumberField name="ec" label="EC" unit="mS/cm" />
                <NumberField name="ph" label="pH" />
                <NumberField name="waterTempF" label="Water temp" unit="°F" />
              </>
            ) : (
              <>
                <NumberField name="tempF" label="Temp" unit="°F" />
                <NumberField name="humidity" label="Humidity" unit="%" />
              </>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-zinc-500">
            The lowest and highest of one day, e.g. from the controller&apos;s
            history.
          </p>
          <label className="flex flex-col gap-1 text-sm">
            Date
            <input
              key={now.getTime()}
              type="date"
              name="day"
              defaultValue={localDay(now)}
              max={localDay(now)}
              required
              className={`${inputClass} self-start`}
            />
          </label>
          <div className="flex flex-wrap gap-3">
            <NumberField name="lowTempF" label="Low temp" unit="°F" />
            <NumberField name="highTempF" label="High temp" unit="°F" />
          </div>
          <div className="flex flex-wrap gap-3">
            <NumberField name="lowHumidity" label="Low humidity" unit="%" />
            <NumberField name="highHumidity" label="High humidity" unit="%" />
          </div>
        </>
      )}

      {state.error && !pending && (
        <p className="text-sm text-red-600">{state.error}</p>
      )}
      {state.saved && !pending && (
        <p className="text-sm text-green-700 dark:text-green-500">
          {state.saved}
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          className="px-4 py-2"
        >
          Close
        </button>
      </div>
    </form>
  );
}

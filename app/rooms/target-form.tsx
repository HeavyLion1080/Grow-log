"use client";

import { useState, useTransition } from "react";
import { formatCalendarDay } from "../batches/format-day";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { RemoveButton } from "./remove-button";
import { removeTarget, saveTarget, type TargetState } from "./target-actions";
import { limitField, limitsOf, MEASURE_NAMES, MEASURES, targetOn, targetsKey, targetText, type Target } from "./targets";

const UNITS = { temp: "°F", humidity: "%", vpd: "kPa", dewPoint: "°F" };
const inputClass = "rounded border border-zinc-300 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900";

/** What the room should be kept at, and the form to change it (T86). `targets` are newest first. */
export function RoomTargets({ roomId, targets }: { roomId: string; targets: Target[] }) {
  // Empty on the server, which doesn't know which day it is here.
  const today = useToday();
  const [isOpen, setIsOpen] = useState(false);
  const [saved, setSaved] = useState("");
  if (!today) return null;
  const current = targetOn(targets, roomId, today);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm">
        <span className="font-medium">Target:</span> {current ? targetText(current) : "none set"}
      </p>
      {isOpen ? (
        <TargetForm
          roomId={roomId}
          targets={targets}
          today={today}
          onClose={() => setIsOpen(false)}
          onSaved={(text) => {
            setSaved(text);
            setIsOpen(false);
          }}
        />
      ) : (
        <button
          type="button"
          onClick={() => {
            setSaved("");
            setIsOpen(true);
          }}
          className="self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
        >
          {current ? "Change target" : "Set a target"}
        </button>
      )}
      {saved && (
        <p role="status" className="text-sm text-green-700 dark:text-green-500">
          {saved}
        </p>
      )}
    </div>
  );
}

function TargetForm({
  roomId,
  targets,
  today,
  onClose,
  onSaved,
}: {
  roomId: string;
  targets: Target[];
  today: string;
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  // As they were when the form opened. The page can load newer ones while it's open.
  const [opened] = useState(() => ({ key: targetsKey(targets), current: targetOn(targets, roomId, today) }));
  // Kept until it saves, so sending it again after a lost connection saves it once. A number
  // changed after an error gets a new ID, so a changed target is never taken as saved.
  const [id, setId] = useState(() => crypto.randomUUID());
  const [state, setState] = useState<TargetState>({});
  const [pending, startTransition] = useTransition();

  function submit(form: HTMLFormElement) {
    const data = new FormData(form);
    data.set("id", id);
    data.set("roomId", roomId);
    data.set("opened", opened.key);
    data.set("timeZone", deviceTimeZone());
    startTransition(async () => {
      try {
        const result = await saveTarget(data);
        setState(result);
        if (!result.ok) return;
        const from = formatCalendarDay(String(data.get("fromDay")));
        // In a transition of its own, so it shows together with the page's new target.
        startTransition(() =>
          onSaved(
            result.until
              ? `Target saved from ${from}. It counts until ${formatCalendarDay(result.until)}, when the next one starts.`
              : `Target saved from ${from}.`,
          ),
        );
      } catch {
        setState({ error: "Couldn't save. Check the connection and try again." });
      }
    });
  }

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
      <form
        onChange={() => {
          if (state.error) setId(crypto.randomUUID());
        }}
        // Not an action: React clears the form after one, even a failed one.
        onSubmit={(e) => {
          e.preventDefault();
          submit(e.currentTarget);
        }}
        className="flex flex-col gap-4"
      >
        <p className="text-sm text-zinc-500">
          Goes for day and night, so make it wide enough for both. Leave out what you don&apos;t steer by.
        </p>
        {MEASURES.map((measure) => {
          const { low, high } = limitsOf(opened.current, measure);
          return (
            <fieldset key={measure} className="flex flex-col gap-1">
              <legend className="text-sm font-medium">{MEASURE_NAMES[measure]}</legend>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                {(["low", "high"] as const).map((side) => (
                  <label key={side} className="flex items-center gap-2">
                    {side === "low" ? "Low" : "High"}
                    <input
                      name={limitField(measure, side)}
                      aria-label={`${side === "low" ? "Low" : "High"} ${MEASURE_NAMES[measure]}`}
                      inputMode="decimal"
                      autoComplete="off"
                      defaultValue={(side === "low" ? low : high) ?? ""}
                      className={`${inputClass} w-20`}
                    />
                  </label>
                ))}
                {UNITS[measure]}
              </div>
              {measure === "vpd" && (
                <p className="text-xs text-zinc-500">
                  From the room&apos;s air. Many charts go by leaf temperature, which gives a lower number. Common starting
                  points, though charts differ: clones 0.4 to 0.8, veg 0.8 to 1.2, flower 1.0 to 1.6.
                </p>
              )}
              {measure === "dewPoint" && <p className="text-xs text-zinc-500">Mostly for drying.</p>}
            </fieldset>
          );
        })}
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">From</span>
          <input name="fromDay" type="date" required max={today} defaultValue={today} className={`${inputClass} self-start`} />
          <span className="text-xs text-zinc-500">
            Change it again when you want, e.g. for late flower. Days before this keep their old target. To fix a wrong one, pick the same date it started.
          </span>
        </label>
        {state.error && !pending && (
          <p role="alert" className="text-sm text-red-600">
            {state.error}
          </p>
        )}
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={pending}
            className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {pending ? "Saving…" : "Save target"}
          </button>
          <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
            Cancel
          </button>
        </div>
      </form>
      {targets.length > 0 && (
        <details>
          <summary>All targets ({targets.length})</summary>
          <ul className="flex flex-col divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
            {targets.map((t) => (
              <li key={t.id} className="py-2">
                <p className="font-medium">From {formatCalendarDay(t.fromDay)}</p>
                <p>{targetText(t)}</p>
                <RemoveButton
                  what="target"
                  confirmText="Its days go back to the target before it, or to none."
                  remove={async () => {
                    const data = new FormData();
                    data.set("id", t.id);
                    data.set("roomId", roomId);
                    const result = await removeTarget(data);
                    // The boxes still hold the old target.
                    if (result.ok) startTransition(() => onSaved(`Target from ${formatCalendarDay(t.fromDay)} removed.`));
                    return result;
                  }}
                />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

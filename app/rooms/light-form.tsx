"use client";

import { useState, useTransition } from "react";
import { orNoAnswer } from "../save-form";
import { batchCount } from "../batches/batch-count";
import { daysBetween } from "../batches/day-counter";
import { formatCalendarDay } from "../batches/format-day";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { removeLights, saveLights, type LightState } from "./light-actions";
import { flipQuestion, LIGHT_HOURS, lightsNow, lightText, lightTimes, type LightChange, type RoomBatch } from "./lights";
import { RemoveButton } from "./remove-button";
import { targetOn, targetsKey } from "./targets";

const inputClass = "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";
const buttonClass = "self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";
const choiceClass = [
  "flex min-h-11 cursor-pointer items-center rounded border border-zinc-300 px-3 text-sm",
  "has-checked:border-zinc-900 has-checked:bg-zinc-900 has-checked:text-white",
  "has-focus-visible:outline-2 has-focus-visible:outline-offset-2",
  "dark:border-zinc-700 dark:has-checked:border-zinc-100 dark:has-checked:bg-zinc-100",
  "dark:has-checked:text-zinc-900",
].join(" ");

/** What a form starts with: from the question after a flip, 12/12 and its day. */
type Start = { hoursOn?: number; day: string };
type Props = { roomId: string; lights: LightChange[]; batches: RoomBatch[]; canChange: boolean };

/** The room's light schedule and the form to change it (T16). `lights` are newest first. */
export function RoomLights({ roomId, lights, batches, canChange }: Props) {
  // Empty on the server, which doesn't know which day it is here.
  const today = useToday();
  const [start, setStart] = useState<Start>();
  const [saved, setSaved] = useState("");
  if (!today) return null;
  const now = lightsNow(lights, roomId, today);
  const question = canChange ? flipQuestion(lights, roomId, batches, { today, timeZone: deviceTimeZone() }) : undefined;
  const staying = question && [
    question.mothers > 0 && `${question.mothers} ${question.mothers === 1 ? "mother" : "mothers"}`,
    question.inVeg > 0 && `${batchCount(question.inVeg)} in veg`,
  ].filter(Boolean).join(" and ");
  const open = (next: Start) => {
    setSaved("");
    setStart(next);
  };

  return (
    <div className="flex flex-col gap-2">
      <p>
        {now ? (
          <>
            <span className="text-xl font-semibold">{lightText(now.hoursOn)}</span>{" "}
            <span className="text-sm text-zinc-600 dark:text-zinc-400">
              {lightTimes(now) && `${lightTimes(now)}, `}since {formatCalendarDay(now.since)} (day {daysBetween(now.since, today) + 1})
            </span>
          </>
        ) : (
          <span className="text-sm">No light schedule logged.</span>
        )}
      </p>
      {question && !start && (
        <div className="flex flex-col gap-2 rounded border border-amber-600 p-3 text-sm">
          <p>
            {question.flipped === 1 ? "1 batch here is" : `${batchCount(question.flipped)} here are`} in flower, but the
            lights aren&apos;t logged as 12/12.
            {staying && ` ${staying} ${question.mothers + question.inVeg === 1 ? "is" : "are"} here too, and 12/12 flips them as well.`}
          </p>
          <button type="button" onClick={() => open({ hoursOn: 12, day: question.day })} className={buttonClass}>
            Log 12/12
          </button>
        </div>
      )}
      {start ? (
        <LightForm
          roomId={roomId}
          lights={lights}
          start={start}
          today={today}
          onClose={() => setStart(undefined)}
          onSaved={(text) => {
            setSaved(text);
            setStart(undefined);
          }}
        />
      ) : (
        canChange && (
          <button type="button" onClick={() => open({ day: today })} className={buttonClass}>
            {now ? "Change lights" : "Log lights"}
          </button>
        )
      )}
      {saved && (
        <p role="status" className="text-sm text-green-700 dark:text-green-500">
          {saved}
        </p>
      )}
    </div>
  );
}

function LightForm({
  roomId,
  lights,
  start,
  today,
  onClose,
  onSaved,
}: {
  roomId: string;
  lights: LightChange[];
  start: Start;
  today: string;
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  // As they were when the form opened. The page can load newer ones while it's open.
  const [opened] = useState(() => targetsKey(lights));
  const [onAt] = useState(() => targetOn(lights, roomId, today)?.onAt?.slice(0, 5) ?? "");
  // Kept until it saves, so sending it again after a lost connection saves it once. Something
  // changed after an error gets a new ID, so it's never taken as saved.
  const [id, setId] = useState(() => crypto.randomUUID());
  const [picked, setPicked] = useState(start.hoursOn === undefined ? "" : String(start.hoursOn));
  const [state, setState] = useState<LightState>({});
  const [pending, startTransition] = useTransition();

  function submit(form: HTMLFormElement) {
    const data = new FormData(form);
    if (picked !== "other") data.set("hoursOn", picked);
    data.set("id", id);
    data.set("roomId", roomId);
    data.set("opened", opened);
    data.set("timeZone", deviceTimeZone());
    startTransition(async () => {
      const result: LightState = await orNoAnswer(() => saveLights(data), true);
      setState(result);
      if (!result.ok) return;
      const from = formatCalendarDay(String(data.get("fromDay")));
      // In a transition of its own, so it shows together with the page's new schedule.
      startTransition(() =>
        onSaved(
          result.until
            ? `Lights saved from ${from}. They count until ${formatCalendarDay(result.until)}, when the next change starts.`
            : `Lights saved from ${from}.`,
        ),
      );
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
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Hours on / off</legend>
          <div className="flex flex-wrap gap-2">
            {[...LIGHT_HOURS.map((h) => [String(h), lightText(h)]), ["other", "Other"]].map(([value, text]) => (
              <label key={value} className={choiceClass}>
                <input
                  type="radio"
                  name="schedule"
                  value={value}
                  required
                  checked={picked === value}
                  onChange={() => setPicked(value)}
                  className="sr-only"
                />
                {text}
              </label>
            ))}
          </div>
          {picked === "other" && (
            <label className="flex items-center gap-2 text-sm">
              Hours on
              <input name="hoursOn" inputMode="decimal" autoComplete="off" required className={`${inputClass} w-20`} />
            </label>
          )}
        </fieldset>
        {picked !== "" && picked !== "24" && picked !== "0" && (
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Lights come on at (optional)</span>
            <input name="onAt" type="time" defaultValue={onAt} className={`${inputClass} self-start`} />
            <span className="text-xs text-zinc-500">So a night reading is held against the room&apos;s lights-off target.</span>
          </label>
        )}
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">From</span>
          <input name="fromDay" type="date" required max={today} defaultValue={start.day} className={`${inputClass} self-start`} />
          <span className="text-xs text-zinc-500">
            The first day on this schedule. To fix a wrong one, pick the same date it started.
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
            {pending ? "Saving…" : "Save lights"}
          </button>
          <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
            Cancel
          </button>
        </div>
      </form>
      {lights.length > 0 && (
        <details>
          <summary>All light changes ({lights.length})</summary>
          <ul className="flex flex-col divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
            {lights.map((l) => (
              <li key={l.id} className="py-2">
                <p>
                  <span className="font-medium">{lightText(l.hoursOn)}</span> from {formatCalendarDay(l.fromDay)}
                  {lightTimes(l) && `, ${lightTimes(l)}`}
                </p>
                <RemoveButton
                  what="light change"
                  confirmText="Its days go back to the schedule before it, or to none."
                  remove={async () => {
                    const data = new FormData();
                    data.set("id", l.id);
                    data.set("roomId", roomId);
                    const result = await removeLights(data);
                    if (result.ok) startTransition(() => onSaved(`${lightText(l.hoursOn)} from ${formatCalendarDay(l.fromDay)} removed.`));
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

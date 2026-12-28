"use client";

import { useState } from "react";
import { HeightInput } from "@/app/batches/height-input";
import { MAX_NOTES_LENGTH } from "@/app/batches/limits";
import { TestDatabaseNote } from "@/app/batches/test-database";
import { deviceTimeZone, useToday } from "@/app/batches/use-today";
import { Buttons, useSave } from "@/app/save-form";
import { formatDay } from "@/app/batches/format-day";
import { markPlant, removeMark } from "./actions";
import { MARKS, markText, type MarkKind, type PlantMark } from "./marks";

const inputClass = "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";
const choiceClass = "flex min-h-11 items-center gap-2 rounded border border-zinc-300 px-3 dark:border-zinc-700";

/** Says how a plant differs from the rest of its batch (T113). */
export function MarkPlant({ plantId, batchId }: { plantId: string; batchId: string }) {
  const [isOpen, setIsOpen] = useState(false);
  if (!isOpen) {
    return (
      <button type="button" onClick={() => setIsOpen(true)} className="min-h-12 self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700">
        Say what&apos;s different
      </button>
    );
  }
  return <MarkForm plantId={plantId} batchId={batchId} onClose={() => setIsOpen(false)} />;
}

function MarkForm({ plantId, batchId, onClose }: { plantId: string; batchId: string; onClose: () => void }) {
  const [id] = useState(() => crypto.randomUUID());
  const [what, setWhat] = useState<MarkKind>();
  const [day, setDay] = useState<string>();
  const today = useToday();
  const { error, pending, submit } = useSave(markPlant, onClose);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        for (const [name, value] of Object.entries({ id, plantId, batchId, timeZone: deviceTimeZone() })) data.set(name, value);
        submit(data);
      }}
      className="flex w-full flex-col gap-4 rounded border border-zinc-300 p-4 dark:border-zinc-700"
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">What&apos;s different from the rest of the batch?</legend>
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(MARKS) as MarkKind[]).map((k) => (
            <label key={k} className={choiceClass}>
              <input type="radio" name="what" value={k} required checked={what === k} onChange={() => setWhat(k)} />
              {MARKS[k].name}
            </label>
          ))}
        </div>
      </fieldset>
      {what && what !== "other" && (
        <fieldset key={what} className="flex flex-wrap gap-2">
          <legend className="mb-1 text-sm font-medium">Which way?</legend>
          {(["yes", "no"] as const).map((more) => (
            <label key={more} className={choiceClass}>
              <input type="radio" name="more" value={more} required />
              {more === "yes" ? MARKS[what].more : MARKS[what].less}
            </label>
          ))}
        </fieldset>
      )}
      {what === "height" && <HeightInput isOptional />}
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{what === "other" ? "What's different?" : "What may have caused it? (optional)"}</span>
        <textarea name="notes" rows={2} required={what === "other"} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Date</span>
        <input name="date" type="date" required max={today || undefined} value={day ?? today} onChange={(e) => setDay(e.target.value)} className={`${inputClass} self-start`} />
      </label>
      <TestDatabaseNote />
      <Buttons error={error} pending={pending} onClose={onClose} />
    </form>
  );
}

/** What was said about a plant, newest first, each with a way to take it back. */
export function MarkList({ marks }: { marks: PlantMark[] }) {
  const today = useToday();
  const [asking, setAsking] = useState<string>();
  const { error, pending, submit } = useSave((data) => removeMark(String(data.get("id"))), () => setAsking(undefined));
  return (
    <ul className="flex flex-col gap-3 text-sm">
      {marks.toReversed().map((m) => (
        <li key={m.id} className="border-l-2 border-zinc-300 pl-3 dark:border-zinc-700">
          <span className="font-medium">{markText(m)}</span>
          {today && ` · ${formatDay(m.seenAt)}`}
          {m.notes && <p className="whitespace-pre-wrap text-zinc-600 dark:text-zinc-400">{m.notes}</p>}
          {asking === m.id ? (
            <div className="flex flex-col gap-1">
              <p>Remove this?</p>
              {error && !pending && <p role="alert" className="text-red-600">{error}</p>}
              <div className="flex gap-3">
                <button type="button" disabled={pending} className="underline" onClick={() => {
                  const data = new FormData();
                  data.set("id", m.id);
                  submit(data);
                }}>
                  Remove
                </button>
                <button type="button" disabled={pending} className="underline" onClick={() => setAsking(undefined)}>Keep it</button>
              </div>
            </div>
          ) : (
            <button type="button" className="block underline" aria-label={`Remove: ${markText(m)}`} onClick={() => setAsking(m.id)}>Remove</button>
          )}
        </li>
      ))}
    </ul>
  );
}

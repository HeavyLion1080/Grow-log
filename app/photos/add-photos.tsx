"use client";

import { useEffect, useRef, useState } from "react";
import type { DayEvent } from "@/app/batches/day-counter";
import { formatCalendarDay } from "@/app/batches/format-day";
import { MAX_NOTES_LENGTH } from "@/app/batches/limits";
import { TestDatabaseNote } from "@/app/batches/test-database";
import { deviceTimeZone, useToday } from "@/app/batches/use-today";
import { orNoAnswer } from "@/app/save-form";
import { savePhoto, startPhoto } from "./actions";
import { longSideFor } from "./photo-rules";
import { dayOf, drawPhoto } from "./shrink";

type Pick = { id: string; file: File; day?: string; state: "waiting" | "sending" | "saved"; error?: string };

const buttonClass = "min-h-12 rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";
const inputClass = "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/** Sends one photo and saves it. Safe to do again: its ID stays the same. Returns why it didn't work. */
async function send(pick: Pick, batchId: string, day: string, caption: string, longSide?: number): Promise<string | undefined> {
  let drawn;
  try {
    drawn = await drawPhoto(pick.file, longSide);
  } catch {
    return "This browser can't open this photo. Take a screenshot of it, or save it as a JPEG first.";
  }
  const start = await orNoAnswer(() => startPhoto(pick.id, batchId, drawn.photo.size, drawn.small.size), true);
  if (start.error !== undefined) return start.error;
  // Saved by a try whose answer got lost. Saving it again changes nothing, but loads the page's photos.
  const isSaved = "isSaved" in start && start.isSaved;
  if (!isSaved) {
    if (!("url" in start) || !start.url || !start.smallUrl) return "Couldn't send the photo. Please try again.";
    try {
      const put = (url: string, body: Blob) => fetch(url, { method: "PUT", body, headers: { "Content-Type": "image/jpeg" } });
      const answers = await Promise.all([put(start.url, drawn.photo), put(start.smallUrl, drawn.small)]);
      if (!answers.every((a) => a.ok)) return "Couldn't send the photo. Please try again.";
    } catch {
      return "The connection dropped, so this photo wasn't saved.";
    }
  }
  const data = new FormData();
  for (const [name, value] of Object.entries({
    id: pick.id, batchId, date: day, caption, timeZone: deviceTimeZone(), width: String(drawn.width), height: String(drawn.height),
  })) data.set(name, value);
  return (await orNoAnswer(() => savePhoto(data), true)).error;
}

/** Adds photos to a batch (T31): from the camera or the phone's photos, several at once. */
export function AddPhotos({ batchId, events }: { batchId: string; events: DayEvent[] }) {
  const [isOpen, setIsOpen] = useState(false);
  if (!isOpen) {
    return (
      <button type="button" onClick={() => setIsOpen(true)} className={`mt-2 ${buttonClass}`}>
        Add photos
      </button>
    );
  }
  return <AddPhotosForm batchId={batchId} events={events} onClose={() => setIsOpen(false)} />;
}

function AddPhotosForm({ batchId, events, onClose }: { batchId: string; events: DayEvent[]; onClose: () => void }) {
  const [picks, setPicks] = useState<Pick[]>([]);
  const [pickedDay, setPickedDay] = useState<string>();
  const [caption, setCaption] = useState("");
  const [isSending, setIsSending] = useState(false);
  const today = useToday();

  const left = picks.filter((p) => p.state !== "saved");
  // A day a camera got wrong, e.g. a clock that's ahead, counts as today.
  const dayFor = (p: Pick) => pickedDay ?? (p.day && p.day <= today ? p.day : today);
  const days = [...new Set(left.map(dayFor))].sort();

  async function add(files: File[]) {
    const added = await Promise.all(
      files.map(async (file): Promise<Pick> => {
        return { id: crypto.randomUUID(), file, day: await dayOf(file).catch(() => undefined), state: "waiting" };
      }),
    );
    setPicks((old) => [...old, ...added]);
  }

  const change = (id: string, to: Partial<Pick>) => setPicks((old) => old.map((p) => (p.id === id ? { ...p, ...to } : p)));

  async function sendAll() {
    setIsSending(true);
    let failed = 0;
    // One by one, since a phone can't hold many full-size photos at once.
    for (const pick of left) {
      change(pick.id, { state: "sending", error: undefined });
      const day = dayFor(pick);
      const error = await send(pick, batchId, day, caption, longSideFor(events, day, deviceTimeZone()));
      if (error) failed++;
      change(pick.id, error ? { state: "waiting", error } : { state: "saved" });
    }
    setIsSending(false);
    if (failed === 0) onClose();
  }

  const savedCount = picks.length - left.length;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void sendAll();
      }}
      className="mt-3 flex w-full flex-col gap-4 rounded border border-zinc-300 p-4 dark:border-zinc-700"
    >
      <h2 className="text-lg font-medium">Add photos</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">Turn the grow lights off or use the flash, so the colors are right.</p>
      <div className="flex flex-wrap gap-3">
        <FileButton label="Take a photo" isCamera isOff={isSending} onFiles={add} />
        <FileButton label="Pick from your photos" isOff={isSending} onFiles={add} />
      </div>

      {picks.length > 0 && (
        <ul className="grid grid-cols-3 gap-3">
          {picks.map((p, i) => (
            <li key={p.id} className="flex flex-col gap-1 text-sm">
              <Preview file={p.file} label={`Photo ${i + 1}`} />
              {p.state === "saved" && <span className="text-green-700 dark:text-green-500">Saved</span>}
              {p.state === "sending" && <span>Sending…</span>}
              {p.error && <span role="alert" className="text-red-600">{p.error}</span>}
              {p.state === "waiting" && !isSending && (
                <button type="button" onClick={() => setPicks((old) => old.filter((o) => o.id !== p.id))} className="self-start underline" aria-label={`Leave out photo ${i + 1}`}>
                  Leave out
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">What is it of? (optional)</span>
        <input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={MAX_NOTES_LENGTH} disabled={isSending} placeholder="e.g. top bud" className={inputClass} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Day taken</span>
        <input
          type="date"
          required={days.length <= 1}
          max={today || undefined}
          value={pickedDay ?? (days.length > 1 ? "" : (days[0] ?? today))}
          onChange={(e) => setPickedDay(e.target.value || undefined)}
          disabled={isSending}
          className={`${inputClass} self-start`}
        />
      </label>
      {days.length > 1 && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Each photo goes on the day it was taken, from {formatCalendarDay(days[0])} to {formatCalendarDay(days.at(-1)!)}. Pick a day to put them all on that one.
        </p>
      )}

      <TestDatabaseNote />
      {savedCount > 0 && !isSending && left.length > 0 && (
        <p className="text-sm">{savedCount} saved, {left.length} not yet. Keep this open and save again.</p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={isSending || left.length === 0} className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900">
          {isSending ? `Sending ${Math.min(savedCount + 1, picks.length)} of ${picks.length}…` : left.length > 1 ? `Save ${left.length} photos` : "Save"}
        </button>
        <button type="button" onClick={onClose} disabled={isSending} className="px-4 py-2">
          {savedCount > 0 ? "Close" : "Cancel"}
        </button>
      </div>
    </form>
  );
}

/** Made again each time it shows, since Next keeps a page that was left but runs its clean-up. */
function Preview({ file, label }: { file: File; label: string }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  // eslint-disable-next-line @next/next/no-img-element -- a file on this device
  return <img ref={ref} alt={label} className="aspect-square w-full rounded object-cover" />;
}

/** A file box that looks like a button. */
function FileButton({ label, isCamera, isOff, onFiles }: { label: string; isCamera?: boolean; isOff: boolean; onFiles: (files: File[]) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" disabled={isOff} onClick={() => ref.current?.click()} className={`${buttonClass} disabled:opacity-50`}>
        {label}
      </button>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        aria-label={label}
        capture={isCamera ? "environment" : undefined}
        multiple={!isCamera}
        hidden
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          // So the same photo can be picked again.
          e.target.value = "";
        }}
      />
    </>
  );
}

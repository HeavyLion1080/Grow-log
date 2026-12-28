"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { tapLinkClass } from "@/app/tap-size";
import { Buttons, orNoAnswer, useSave } from "@/app/save-form";
import { dayIn } from "@/app/batches/event-time";
import { MAX_NOTES_LENGTH } from "@/app/batches/limits";
import { deviceTimeZone, useToday } from "@/app/batches/use-today";
import { type About, AboutSelect } from "./about";
import { removePhoto, updatePhoto } from "./actions";
import type { ShownPhoto } from "./photo-rules";

/** Small copies of some photos (T31). A tap opens one in full, where it can be removed too. */
export function PhotoRow({ photos, label, about }: { photos: ShownPhoto[]; label: string; about?: About[] }) {
  return (
    <ul className="mt-1 grid grid-cols-3 gap-2 sm:grid-cols-4">
      {photos.map((p, i) => (
        <li key={p.id}>
          <OnePhoto photo={p} label={photos.length > 1 ? `${label}, ${i + 1} of ${photos.length}` : label} about={about} />
        </li>
      ))}
    </ul>
  );
}

export function OnePhoto({ photo, label, about = [] }: { photo: ShownPhoto; label: string; about?: About[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  // The full photo is only loaded once it's opened, since downloads are limited.
  const [isOpen, setIsOpen] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [isFixing, setIsFixing] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const remove = () =>
    startTransition(async () => {
      const result = await orNoAnswer(() => removePhoto(photo.id), true);
      setError(result.error);
    });

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`Open ${label}`}
        onClick={() => {
          setIsOpen(true);
          ref.current?.showModal();
        }}
        className="block w-full"
      >
        <Image src={`/photos/${photo.id}?small`} alt={label} width={160} height={160} unoptimized className="aspect-square w-full rounded bg-zinc-100 object-cover dark:bg-zinc-800" />
      </button>
      <dialog
        ref={ref}
        aria-label={label}
        onClose={() => {
          setIsOpen(false);
          setIsAsking(false);
          setIsFixing(false);
        }}
        className="m-auto max-h-dvh w-full max-w-4xl overflow-y-auto bg-background text-foreground backdrop:bg-black/80"
      >
        {isOpen && (
          <div className="flex flex-col gap-3 p-3">
            <Image src={`/photos/${photo.id}`} alt={label} width={photo.width} height={photo.height} unoptimized className="h-auto max-h-[75dvh] w-full object-contain" />
            <p className="text-sm">
              {label}
              {photo.plant && <> · <Link href={`/plants/${photo.plant.id}`} className={tapLinkClass}>Plant {photo.plant.code}</Link></>}
            </p>
            {error && !pending && <p role="alert" className="text-sm text-red-600">{error}</p>}
            {isFixing ? (
              <FixPhoto photo={photo} about={photo.loggedOn ? [] : about} onClose={() => setIsFixing(false)} />
            ) : isAsking ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm">
                  Remove this photo? It can&apos;t be brought back in the app.
                  {photo.loggedOn && ` It also goes from ${photo.loggedOn} and every batch split from it.`}
                </p>
                <div className="flex gap-3">
                  <button type="button" disabled={pending} onClick={remove} className="rounded bg-red-700 px-4 py-2 text-white disabled:opacity-50">
                    {pending ? "Removing…" : "Remove photo"}
                  </button>
                  <button type="button" disabled={pending} onClick={() => setIsAsking(false)} className="px-4 py-2">Keep it</button>
                </div>
              </div>
            ) : (
              <div className="flex justify-between gap-3">
                <button type="button" onClick={() => setIsAsking(true)} className="text-sm underline">Remove</button>
                <button type="button" onClick={() => setIsFixing(true)} className="text-sm underline">Change</button>
                <a href={`/photos/${photo.id}`} target="_blank" className={tapLinkClass}>Full size</a>
                <button type="button" onClick={() => ref.current?.close()} className="rounded border border-zinc-300 px-4 py-2 dark:border-zinc-700">Close</button>
              </div>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}

const inputClass = "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/** A photo's day, text (T331) and what it goes with (T335). */
function FixPhoto({ photo, about, onClose }: { photo: ShownPhoto; about: About[]; onClose: () => void }) {
  const today = useToday();
  const { error, pending, submit } = useSave(updatePhoto, onClose);
  // As the form opened, so an old one never writes over a newer change.
  const [opened] = useState(() => ({ date: dayIn(deviceTimeZone(), photo.takenAt), caption: photo.caption ?? "", eventId: photo.eventId ?? "" }));
  const isOffered = about.length > 0 && (!opened.eventId || about.some((a) => a.id === opened.eventId));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        data.set("id", photo.id);
        data.set("timeZone", deviceTimeZone());
        data.set("openedDate", opened.date);
        data.set("openedCaption", opened.caption);
        data.set("openedEventId", opened.eventId);
        // Not asked here, e.g. on a plant's page: it stays as it is.
        if (!isOffered) data.set("eventId", opened.eventId);
        submit(data);
      }}
      className="flex flex-col gap-3"
    >
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Day it was taken</span>
        <input name="date" type="date" required max={today} defaultValue={dayIn(deviceTimeZone(), photo.takenAt)} className={`${inputClass} self-start`} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Text (optional)</span>
        <textarea name="caption" rows={2} maxLength={MAX_NOTES_LENGTH} defaultValue={photo.caption ?? ""} className={inputClass} />
      </label>
      {isOffered && <AboutSelect about={about} defaultValue={opened.eventId} />}
      <Buttons error={error} pending={pending} onClose={onClose} />
    </form>
  );
}

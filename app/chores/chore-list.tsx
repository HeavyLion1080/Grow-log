"use client";

import Link from "next/link";
import { useState } from "react";
import { daysBetween } from "../batches/day-counter";
import { tagClass } from "../batches/tag-class";
import { deviceTimeZone } from "../batches/use-today";
import { useSave } from "../save-form";
import { tapLinkClass } from "../tap-size";
import { checkChore, undoChore } from "./actions";
import { dayBefore, dueChores, everyText, type Chore } from "./chores";

/** The rooms' chores on the Today page (T239): what's due, and what was ticked today. */
export function ChoreList({ chores, today }: { chores: Chore[]; today: string }) {
  const { due, done } = dueChores(chores, today);
  if (due.length + done.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Room chores</h2>
      <ul className="flex flex-col gap-3">
        {due.map(({ chore, day }) => (
          <DueChore key={`${chore.id} ${day}`} chore={chore} daysLate={daysBetween(day, today)} today={today} />
        ))}
        {done.map((chore) => (
          <DoneChore key={chore.last!.id} chore={chore} />
        ))}
      </ul>
    </section>
  );
}

function About({ chore }: { chore: Chore }) {
  return (
    <p className="text-sm text-zinc-600 dark:text-zinc-400">
      <Link href={`/rooms/${chore.roomId}`} className={tapLinkClass}>
        {chore.roomName}
      </Link>{" "}
      · {everyText(chore.everyDays)}
    </p>
  );
}

function DueChore({ chore, daysLate, today }: { chore: Chore; daysLate: number; today: string }) {
  // Kept, so sending it again after a lost connection saves it once.
  const [id] = useState(() => crypto.randomUUID());
  const { error, pending, submit } = useSave(checkChore, () => {});
  const save = (day: string, isSkipped = false) => {
    const data = new FormData();
    data.set("id", id);
    data.set("choreId", chore.id);
    data.set("day", day);
    data.set("timeZone", deviceTimeZone());
    if (isSkipped) data.set("skipped", "on");
    submit(data);
  };
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
      <div>
        <p className="font-medium wrap-anywhere">
          {chore.name}
          {daysLate > 0 && (
            <span className={`${tagClass} ml-2`}>
              {daysLate} {daysLate === 1 ? "day" : "days"} late
            </span>
          )}
        </p>
        <About chore={chore} />
      </div>
      {error && !pending && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          aria-label={`Done: ${chore.name}`}
          disabled={pending}
          onClick={() => save(today)}
          className="min-h-12 rounded bg-zinc-900 px-5 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Saving…" : "Done"}
        </button>
        <button
          type="button"
          aria-label={`Skip: ${chore.name}`}
          disabled={pending}
          onClick={() => save(today, true)}
          className="min-h-12 rounded border border-zinc-300 px-3 py-1 text-sm disabled:opacity-50 dark:border-zinc-700"
        >
          Skip
        </button>
        <button
          type="button"
          aria-label={`Done yesterday: ${chore.name}`}
          disabled={pending}
          onClick={() => save(dayBefore(today))}
          className="min-h-12 rounded border border-zinc-300 px-3 py-1 text-sm disabled:opacity-50 dark:border-zinc-700"
        >
          Done yesterday
        </button>
      </div>
    </li>
  );
}

function DoneChore({ chore }: { chore: Chore }) {
  const { error, pending, submit } = useSave(() => undoChore(chore.last!.id), () => {});
  return (
    <li className="flex items-center justify-between gap-3 text-sm">
      <div>
        {chore.last!.isSkipped ? "Skipped:" : "✓"} {chore.name}
        <About chore={chore} />
        {error && !pending && (
          <p role="alert" className="text-red-600">
            {error}
          </p>
        )}
      </div>
      <button type="button" aria-label={`Undo ${chore.name}`} disabled={pending} onClick={() => submit(new FormData())} className="shrink-0 underline">
        Undo
      </button>
    </li>
  );
}

"use client";

import { MAX_DETAIL } from "@/db/see-and-do";
import { BROKEN_UP, MAX_REVIEWER, SMOKE_HINTS, SMOKE_NAMES, type SmokeAspect, WHOLE_BUD } from "@/db/smoke-review";
import { Scores } from "./scores";
import type { SmokeFields } from "./smoke";

/** The names reviews were saved with before, to pick from. On the batch page only. */
export const REVIEWERS_LIST = "reviewers";

const inputClass = "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

function Part({ title, aspects, event }: { title: string; aspects: readonly SmokeAspect[]; event?: Partial<SmokeFields> }) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 font-medium">{title}</legend>
      {aspects.map((a) => (
        <Scores
          key={a}
          name={a}
          label={SMOKE_NAMES[a]}
          hint={SMOKE_HINTS[a]}
          empty="Not rated"
          defaultValue={event?.review?.[a] ? String(event.review[a]) : undefined}
        />
      ))}
    </fieldset>
  );
}

/** A smoke review (T29), also to fix one: `event` is what it says now. */
export function SmokeInput({ event }: { event?: Partial<SmokeFields> }) {
  return (
    <>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">Rate what you want and leave the rest.</p>
      <Part title="Before it's broken up" aspects={WHOLE_BUD} event={event} />
      <Part title="Broken up and smoked" aspects={BROKEN_UP} event={event} />
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">What it tastes like (optional)</span>
        <input name="tastesLike" maxLength={MAX_DETAIL} placeholder="Gas, citrus" defaultValue={event?.detail ?? undefined} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Who reviewed it (optional)</span>
        <input
          name="reviewer"
          maxLength={MAX_REVIEWER}
          list={REVIEWERS_LIST}
          autoComplete="off"
          defaultValue={event?.reviewer ?? undefined}
          className={inputClass}
        />
      </label>
    </>
  );
}

"use client";

import { useState } from "react";
import { type CornerCounts, CORNERS, countOf } from "../../db/corners";
import { Buttons, useSave } from "../save-form";
import { saveCornerCounts } from "./actions";
import { CORNER_NAMES } from "./plant-chart";

/** How much each corner counts in Overall (T324): someone who washes ranks plants differently than someone who sells flower. */
export function CornerCountsForm({ counts }: { counts: CornerCounts }) {
  const [isOpen, setIsOpen] = useState(false);
  const { error, pending, submit } = useSave(saveCornerCounts, () => setIsOpen(false));
  if (!isOpen) {
    return (
      <button type="button" onClick={() => setIsOpen(true)} className="self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700">
        Change what counts
      </button>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
      className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800"
    >
      <p>How much each one counts in Overall, everywhere in the app.</p>
      {CORNERS.map((c) => (
        <label key={c} className="flex items-center justify-between gap-3">
          <span className="font-medium">{CORNER_NAMES[c]}</span>
          <select name={c} defaultValue={countOf(counts, c)} className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900">
            <option value={1}>Counts</option>
            <option value={2}>Counts double</option>
            <option value={0}>Left out</option>
          </select>
        </label>
      ))}
      <Buttons error={error} pending={pending} onClose={() => setIsOpen(false)} />
    </form>
  );
}

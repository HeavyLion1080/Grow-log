"use client";

import { useActionState } from "react";
import { addPhenos, type AddPhenosState } from "./actions";
import { MAX_PHENOS_PER_ADD } from "./pheno-range";

const initialState: AddPhenosState = {};
const inputClass =
  "rounded border border-zinc-300 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900";

/** Adds more phenos to a saved strain, e.g. from a second seed pack. */
export function AddPhenosForm({ strainId, nextNumber }: { strainId: string; nextNumber: number }) {
  const [state, action, pending] = useActionState(addPhenos, initialState);

  return (
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer text-zinc-600 dark:text-zinc-400">Add phenos</summary>
      <form action={action} className="mt-2 flex flex-wrap items-center gap-2">
        <input type="hidden" name="strainId" value={strainId} />
        <span>Phenos</span>
        <input
          name="count"
          type="number"
          min={1}
          max={MAX_PHENOS_PER_ADD}
          required
          placeholder="10"
          aria-label="Number of phenos"
          className={`${inputClass} w-20`}
        />
        <span>starting at #</span>
        {/* Keyed so the default moves on after phenos are added. */}
        <input
          key={nextNumber}
          name="start"
          type="number"
          min={1}
          required
          defaultValue={nextNumber}
          aria-label="Starting pheno number"
          className={`${inputClass} w-20`}
        />
        <button type="submit" disabled={pending} className="rounded border px-3 py-1 disabled:opacity-50">
          {pending ? "Adding…" : "Add"}
        </button>
      </form>
      {state.error && <p className="mt-1 text-red-600">{state.error}</p>}
      {state.added && !pending && <p className="mt-1 text-green-700">{state.added}</p>}
    </details>
  );
}

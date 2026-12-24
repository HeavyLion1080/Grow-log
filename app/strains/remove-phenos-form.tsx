"use client";

import { startTransition, useActionState, useState } from "react";
import { removePhenos, type RemovePhenosState } from "./actions";
import { numberList } from "./pheno-range";

const initialState: RemovePhenosState = {};

/**
 * Takes a wrong number off a strain, e.g. #1700 typed for #17 (T159). Only lists phenos that never
 * had a batch and aren't keepers. `phenos` can be empty, so what the last save said stays.
 */
export function RemovePhenosForm({
  strainId,
  phenos,
  keepers,
  edited,
}: {
  strainId: string;
  phenos: { id: string; number: number }[];
  /** Numbers with no batch that can't be removed, so the form says why they aren't listed. */
  keepers: number[];
  edited: number[];
}) {
  const [ticked, setTicked] = useState<string[]>([]);
  const [state, save, pending] = useActionState(
    async (_prev: RemovePhenosState, formData: FormData) => {
      const result = await removePhenos(formData);
      if (result.removed) setTicked([]);
      return result;
    },
    initialState,
  );
  // One can leave the list while it's ticked, e.g. it got a batch on another phone.
  const picked = phenos.filter((p) => ticked.includes(p.id));

  return (
    <>
      {phenos.length > 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const formData = new FormData();
            formData.set("strainId", strainId);
            for (const p of picked) formData.append("phenoId", p.id);
            startTransition(() => save(formData));
          }}
          className="mt-3 flex flex-col gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800"
        >
          <fieldset className="flex max-h-48 flex-wrap gap-x-4 overflow-y-auto">
            <legend>Never had a batch</legend>
            {phenos.map((p) => (
              <label key={p.id} className="flex min-h-11 items-center gap-1">
                <input
                  type="checkbox"
                  checked={ticked.includes(p.id)}
                  onChange={(e) =>
                    setTicked(
                      e.target.checked ? [...ticked, p.id] : ticked.filter((id) => id !== p.id),
                    )
                  }
                />
                #{p.number}
              </label>
            ))}
          </fieldset>
          <p className="text-zinc-600 dark:text-zinc-400">
            Only remove a number you never put on a plant or a tag.
          </p>
          <button
            type="submit"
            disabled={pending || picked.length === 0}
            className="self-start rounded border px-3 py-1 disabled:opacity-50"
          >
            {pending
              ? "Removing…"
              : picked.length > 0
                ? `Remove ${numberList(picked.map((p) => p.number))}`
                : "Remove"}
          </button>
        </form>
      )}
      {keepers.length > 0 && (
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">
          To remove {numberList(keepers)}, untick {keepers.length === 1 ? "it" : "them"} under Keepers
          first.
        </p>
      )}
      {edited.length > 0 && (
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">
          {numberList(edited)} can&apos;t be removed: a batch was edited from that number to another,
          so it may have been a real plant.
        </p>
      )}
      {state.error && !pending && <p className="mt-1 text-red-600">{state.error}</p>}
      {state.removed && !pending && <p className="mt-1 text-green-700">{state.removed}</p>}
    </>
  );
}

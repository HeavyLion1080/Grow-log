"use client";

import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { undoSplit, type VoidState } from "./actions";

const initialState: VoidState = {};

/**
 * Puts a split batch back together and drops the batches it was split into. Asks first (T150), since a
 * mis-tap means splitting again, and the new batches' labels stay taken.
 */
export function UndoSplit({ batchId, splitInto = [], runs }: { batchId: string; splitInto?: string[]; /** What it does to runs, if anything (`undoSplitRuns`). */ runs?: string }) {
  const [isAsking, setIsAsking] = useState(false);
  const [state, undo, pending] = useSaveAction(() => undoSplit(batchId), initialState);

  if (!isAsking) {
    return (
      <button
        type="button"
        onClick={() => setIsAsking(true)}
        className="mt-2 rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
      >
        Undo split
      </button>
    );
  }
  const names = splitInto.map((label) => `"${label}"`);
  const which =
    names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : "the new batches";
  return (
    <div className="mt-3 flex w-full flex-col gap-2 border-t border-zinc-200 pt-3 text-sm dark:border-zinc-800">
      <p>
        Undo the split? The plants go back into this batch, and {which} stop counting. Their labels
        stay taken. To split again later, use new labels.
      </p>
      {runs && <p className="text-amber-700 dark:text-amber-500">{runs}</p>}
      {state.error && !pending && <p className="text-red-600">{state.error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => startTransition(() => undo())}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Undoing…" : "Yes, undo split"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => setIsAsking(false)}
          className="px-4 py-2"
        >
          Keep the split
        </button>
      </div>
    </div>
  );
}

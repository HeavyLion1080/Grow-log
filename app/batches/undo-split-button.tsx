"use client";

import { startTransition, useActionState } from "react";
import { undoSplit, type VoidState } from "./actions";

const initialState: VoidState = {};

/** Puts a split batch back together and drops the batches it was split into. */
export function UndoSplit({ batchId }: { batchId: string }) {
  const [state, undo, pending] = useActionState(
    () => undoSplit(batchId),
    initialState,
  );

  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => startTransition(() => undo())}
        className="mt-2 rounded border border-zinc-300 px-3 py-1 text-sm disabled:opacity-50 dark:border-zinc-700"
      >
        {pending ? "Undoing…" : "Undo split"}
      </button>
      {state.error && !pending && <p className="mt-2 text-sm text-red-600">{state.error}</p>}
    </>
  );
}

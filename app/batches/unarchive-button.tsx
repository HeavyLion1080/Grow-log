"use client";

import { startTransition, useActionState } from "react";
import { unarchiveBatch, type VoidState } from "./actions";

const initialState: VoidState = {};

/** Brings an archived batch back to the stage it had before. */
export function Unarchive({ batchId }: { batchId: string }) {
  const [state, unarchive, pending] = useActionState(
    () => unarchiveBatch(batchId),
    initialState,
  );

  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => startTransition(() => unarchive())}
        className="mt-2 rounded border border-zinc-300 px-3 py-1 text-sm disabled:opacity-50 dark:border-zinc-700"
      >
        {pending ? "Unarchiving…" : "Unarchive"}
      </button>
      {state.error && !pending && <p className="mt-2 text-sm text-red-600">{state.error}</p>}
    </>
  );
}

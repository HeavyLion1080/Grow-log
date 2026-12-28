"use client";

import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { useActionState, useRef, useState, useTransition } from "react";

export type SaveState = { error?: string; ok?: boolean };

/**
 * What a save says, or why there was no answer (T304). Without a connection the call throws, and a throw
 * takes the form off the page with everything typed in it. Offline is only sure if it was so before and
 * after: a save can get through and only its answer get lost. `isSafeToRepeat` is for a save that sends an
 * ID from the device, or sets the same thing again, so the same form sent twice counts once.
 */
export async function orNoAnswer<T extends object>(send: () => Promise<T>, isSafeToRepeat = false): Promise<T | { error: string }> {
  const wasOffline = !navigator.onLine;
  try {
    return await send();
  } catch (err) {
    // Next's own, e.g. a redirect.
    unstable_rethrow(err);
    // The page is from before an update, so trying again never works.
    if (unstable_isUnrecognizedActionError(err)) {
      return { error: "The app was updated, so this wasn't saved. Copy what you typed, then reload the page." };
    }
    return {
      error:
        wasOffline && !navigator.onLine
          ? "No connection, so nothing was saved. Try again when you're back online."
          : isSafeToRepeat
            ? "No answer from the app, so it may be saved already. Save it again just as it is: that never saves it twice."
            : "No answer from the app, so it may be saved already. Check before you save again.",
    };
  }
}

/**
 * useActionState for a save: with no answer the form stays, with what was typed and why. `savedWhen` is
 * for an action that saves a form once (`once` in app/batches/save-once.ts): the form gets an ID, which
 * it keeps until an answer says it was saved, also through a question, since a slow first try can still
 * get through.
 */
export function useSaveAction<S extends { error?: string }>(save: () => Promise<S>, initial: S): [S, () => void, boolean];
export function useSaveAction<S extends { error?: string }, P>(save: (prev: S, payload: P) => Promise<S>, initial: S, savedWhen?: (answer: S) => boolean): [S, (payload: P) => void, boolean];
export function useSaveAction<S extends { error?: string }, P>(save: (prev: S, payload: P) => Promise<S>, initial: S, savedWhen?: (answer: S) => boolean) {
  const saveId = useRef<string>(undefined);
  return useActionState(
    async (prev: S, payload: P): Promise<S> => {
      if (savedWhen && payload instanceof FormData) payload.set("saveId", (saveId.current ??= crypto.randomUUID()));
      const answer = { ...initial, ...(await orNoAnswer(() => save(prev, payload), savedWhen !== undefined)) };
      if (savedWhen?.(answer)) saveId.current = undefined;
      return answer;
    },
    initial as Awaited<S>,
  );
}

/** Sends a form, and keeps what was typed if it doesn't save. Only for a save that's safe to repeat (`orNoAnswer`). */
export function useSave(save: (data: FormData) => Promise<SaveState>, onSaved: () => void) {
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const submit = (data: FormData) =>
    startTransition(async () => {
      const result: SaveState = await orNoAnswer(() => save(data), true);
      setError(result.error);
      // In a transition of its own, so the form closes together with the page's new data.
      if (result.ok) startTransition(onSaved);
    });
  return { error, pending, submit };
}

/** A form's error, Save and Cancel. */
export function Buttons({ error, pending, label = "Save", onClose }: { error?: string; pending: boolean; label?: string; onClose: () => void }) {
  return (
    <>
      {error && !pending && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Saving…" : label}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </>
  );
}

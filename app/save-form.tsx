"use client";

import { useState, useTransition } from "react";

type SaveState = { error?: string; ok?: boolean };

/** Sends a form, and keeps what was typed if it doesn't save. */
export function useSave(save: (data: FormData) => Promise<SaveState>, onSaved: () => void) {
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const submit = (data: FormData) =>
    startTransition(async () => {
      try {
        const result = await save(data);
        setError(result.error);
        // In a transition of its own, so the form closes together with the page's new data.
        if (result.ok) startTransition(onSaved);
      } catch {
        setError("Couldn't save. Check the connection and try again.");
      }
    });
  return { error, pending, submit };
}

/** A form's error, Save and Cancel. */
export function Buttons({ error, pending, onClose }: { error?: string; pending: boolean; onClose: () => void }) {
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
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </>
  );
}

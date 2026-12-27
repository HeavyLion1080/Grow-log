"use client";

import { useState, useTransition } from "react";
import type { RoomState } from "./actions";

type Props = {
  /** What it removes, e.g. "table" or "room". */
  what: string;
  /** Said before the second click. */
  confirmText: string;
  remove: () => Promise<RoomState>;
};

/** A Remove button that asks once more before it removes anything. */
export function RemoveButton({ what, confirmText, remove }: Props) {
  const [isAsking, setIsAsking] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  if (!isAsking) {
    return (
      <button type="button" onClick={() => setIsAsking(true)} className="px-4 py-2 text-red-600">
        Remove {what}
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p>{confirmText}</p>
      {error && !pending && <p className="text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              try {
                setError((await remove()).error);
              } catch {
                setError("Couldn't reach the app. Check the connection and try again.");
              }
            })
          }
          className="rounded bg-red-600 px-4 py-2 text-white disabled:opacity-50"
        >
          {pending ? "Removing…" : `Yes, remove ${what}`}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setIsAsking(false);
            setError(undefined);
          }}
          className="px-4 py-2"
        >
          Keep it
        </button>
      </div>
    </div>
  );
}

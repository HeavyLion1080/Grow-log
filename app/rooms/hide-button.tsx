"use client";

import { useState, useTransition } from "react";
import { setProgramHidden } from "../programs/program-actions";
import { setRecipeHidden } from "../recipes/recipe-actions";
import { setReservoirHidden } from "../reservoirs/reservoir-actions";
import { setHidden } from "./actions";

/** Hides a room, table, reservoir, recipe or program that's no longer used, or brings it back (T65). Nothing in it is lost, so it doesn't ask twice. */
export function HideButton({ kind, id, name, isHidden = false }: { kind: "room" | "table" | "reservoir" | "recipe" | "program"; id: string; name: string; isHidden?: boolean }) {
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col items-start gap-1 text-sm">
      <button
        type="button"
        disabled={pending}
        aria-label={isHidden ? `Bring back ${name}` : undefined}
        onClick={() =>
          startTransition(async () => {
            try {
              const next = !isHidden;
              const result = 
                kind === "program"
                  ? setProgramHidden({ id, isHidden: next })
                  : kind === "recipe"
                  ? setRecipeHidden({ id, isHidden: next })
                  : kind === "reservoir"
                    ? setReservoirHidden({ id, isHidden: next })
                    : setHidden({ kind, id, isHidden: next });
              setError((await result).error);
            } catch {
              setError("Couldn't reach the app. Check the connection and try again.");
            }
          })
        }
        className="rounded border border-zinc-300 px-4 py-2 disabled:opacity-50 dark:border-zinc-700"
      >
        {isHidden ? "Bring back" : `Hide ${kind}`}
      </button>
      {error && !pending && <p className="text-red-600">{error}</p>}
      {!isHidden && (
        <p className="text-xs text-zinc-500">
          For a {kind} you don&apos;t use any more. It can&apos;t be picked, but its history stays, and you can bring it back.
        </p>
      )}
    </div>
  );
}

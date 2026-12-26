"use client";

import { startTransition, useActionState, useState, type ReactNode } from "react";
import { addPhenos, type AddPhenosState } from "./actions";
import { numberList, phenoNumbers } from "./pheno-range";

const initialState: AddPhenosState = {};
const inputClass =
  "rounded border border-zinc-300 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900";

/**
 * Adds phenos to a saved strain: a range from a second seed pack, or a list of cuts that come with
 * their own numbers (T92). `highest` is the strain's highest pheno number, or 0. `children` go in
 * the same fold: the form that removes phenos (T159).
 */
export function AddPhenosForm({
  strainId,
  highest,
  children,
}: {
  strainId: string;
  highest: number;
  children?: ReactNode;
}) {
  const [typed, setTyped] = useState("");
  const [state, save, pending] = useActionState(
    async (_prev: AddPhenosState, formData: FormData) => {
      const result = await addPhenos(_prev, formData);
      if (result.added) setTyped("");
      return result;
    },
    initialState,
  );
  // The question is about what was sent: typing something else drops it.
  const [askedFor, setAskedFor] = useState<string>();
  const warning = state.warning && askedFor === typed ? state.warning : undefined;
  const numbers = typed.trim() ? phenoNumbers(typed) : undefined;

  return (
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer text-zinc-600 dark:text-zinc-400">
        Add or remove phenos
      </summary>
      <form
        // Not action={save}: React clears the form after an action, even a failed one.
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
          setAskedFor(typed);
          startTransition(() => save(formData));
        }}
        className="mt-2 flex flex-col gap-2"
      >
        <input type="hidden" name="strainId" value={strainId} />
        <label className="flex flex-col gap-1">
          <span>Pheno numbers</span>
          <span className="text-zinc-600 dark:text-zinc-400">
            Next new number: #{highest + 1}
            {highest > 0 && ` (after #${highest})`}. Type a range like {highest + 1} to {highest + 10},
            or a list like 1, 7, 17 for cuts that come with their own numbers.
          </span>
          <input
            name="numbers"
            required
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            // Enter would press "Add anyway", the first submit button, while the question shows.
            onKeyDown={(e) => {
              if (e.key === "Enter" && warning) e.preventDefault();
            }}
            placeholder={`${highest + 1} to ${highest + 10}`}
            className={`${inputClass} w-56`}
          />
        </label>
        {Array.isArray(numbers) && !warning && (
          <p className="text-zinc-600 dark:text-zinc-400">Adds {numberList(numbers)}.</p>
        )}
        {warning ? (
          <div role="alert" className="flex flex-col gap-2 text-amber-700 dark:text-amber-500">
            <p>{warning}</p>
            <div className="flex gap-2">
              <button
                type="submit"
                name="acceptedWarning"
                value={warning}
                disabled={pending}
                className="rounded border px-3 py-1 disabled:opacity-50"
              >
                {pending ? "Adding…" : "Add anyway"}
              </button>
              <button type="button" onClick={() => setAskedFor(undefined)} className="px-3 py-1">
                Change the numbers
              </button>
            </div>
          </div>
        ) : (
          <button
            type="submit"
            disabled={pending}
            className="self-start rounded border px-3 py-1 disabled:opacity-50"
          >
            {pending ? "Adding…" : "Add"}
          </button>
        )}
      </form>
      {state.error && !pending && <p className="mt-1 text-red-600">{state.error}</p>}
      {state.added && !pending && <p className="mt-1 text-green-700">{state.added}</p>}
      {children}
    </details>
  );
}

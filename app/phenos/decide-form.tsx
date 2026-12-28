"use client";

import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { DECISION_NAMES, DECISIONS, type Decision } from "@/db/pheno-decisions";
import { MAX_NOTES_LENGTH } from "../batches/limits";
import { DetailPick } from "../batches/see-inputs";
import { TestDatabaseNote } from "../batches/test-database";
import { decidePheno, type DecidePhenoState } from "./actions";
import { reasonsFor } from "./pheno-status";

const HINTS: Record<Decision, string> = {
  keeper: "worth growing again",
  candidate: "maybe, not sure yet",
  dropped: "not worth keeping",
  undecided: "nothing decided",
};

/** Makes a pheno a keeper, candidate, dropped or undecided, and says why (T71, T72). */
export function DecidePheno({ phenoId, status }: { phenoId: string; status: Decision }) {
  const [isOpen, setIsOpen] = useState(false);
  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="min-h-12 self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
      >
        Keep it or drop it
      </button>
    );
  }
  return <DecideForm phenoId={phenoId} status={status} onClose={() => setIsOpen(false)} />;
}

function DecideForm({ phenoId, status, onClose }: { phenoId: string; status: Decision; onClose: () => void }) {
  // What it was when the form opened, so a change on another device since isn't overwritten.
  const [was] = useState(status);
  const [decision, setDecision] = useState(status);
  const [state, save, pending] = useSaveAction(async (_prev: DecidePhenoState, formData: FormData) => {
    const result = await decidePheno(formData);
    if (result.ok) onClose();
    return result;
  }, {});
  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("phenoId", phenoId);
        formData.set("was", was);
        startTransition(() => save(formData));
      }}
      className="flex w-full flex-col gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800"
    >
      <fieldset className="flex flex-col">
        <legend className="text-sm font-medium">What is it?</legend>
        {DECISIONS.map((d) => (
          <label key={d} className="flex min-h-11 items-center gap-2">
            <input type="radio" name="decision" value={d} checked={decision === d} onChange={() => setDecision(d)} />
            <span>
              {DECISION_NAMES[d]} <span className="text-sm text-zinc-500">({HINTS[d]})</span>
            </span>
          </label>
        ))}
      </fieldset>
      {decision !== "undecided" && (
        <DetailPick
          // Reasons to keep and to drop are other lists.
          key={reasonsFor(decision)[0]}
          label="Why? (optional)"
          empty="No reason"
          choices={reasonsFor(decision)}
          required={false}
        />
      )}
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Note (optional)</span>
        <textarea
          name="notes"
          rows={2}
          maxLength={MAX_NOTES_LENGTH}
          className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
        />
      </label>
      {state.error && !pending && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}
      <TestDatabaseNote />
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
    </form>
  );
}

"use client";

import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import type { StrainOption } from "./batch-form";
import { movePop, type MovePopState } from "./edit-actions";
import { FormPick, strainChoices } from "./form-pick";
import { MAX_NOTES_LENGTH } from "./limits";
import { TestDatabaseNote } from "./test-database";

const initialState: MovePopState = {};

type Props = {
  batchId: string;
  strainId: string;
  strainName: string;
  phenoNumber: number;
  /** Its seed pop is known, so all of it can change. */
  hasPop: boolean;
  /** Popped from seeds that are in the app (T120). */
  hasSeeds: boolean;
  /** Every strain, also one with no phenos yet. */
  strains: StrainOption[];
};

/** Changes a pheno (T268) or its whole seed pop (T62) to the strain it really is, with the clones and split batches. */
export function MovePop(props: Props) {
  const [isOpen, setIsOpen] = useState(false);
  if (!isOpen) {
    return (
      <button type="button" onClick={() => setIsOpen(true)} className="mt-2 rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700">
        Wrong strain
      </button>
    );
  }
  return <MovePopForm {...props} onClose={() => setIsOpen(false)} />;
}

function MovePopForm({ batchId, strainId, strainName, phenoNumber, hasPop, hasSeeds, strains, onClose }: Props & { onClose: () => void }) {
  // As it was when the form opened. The page can load a newer batch while it's open.
  const [opened] = useState({ strainId, strainName });
  const [toId, setToId] = useState("");
  const [isWholePop, setIsWholePop] = useState(false);
  // An error or warning is only about the form as it was then.
  const [isResultOld, setIsResultOld] = useState(false);
  const [latest, save, pending] = useSaveAction(
    async (_prev: MovePopState, formData: FormData) => movePop(formData),
    initialState,
  );
  const state = isResultOld ? initialState : latest;

  if (state.done) {
    return (
      <div className="mt-3 flex w-full flex-col gap-2 border-t border-zinc-200 pt-3 text-sm dark:border-zinc-800" role="status">
        <p className="text-green-700">{state.done}</p>
        {state.tags && (
          <ul className="columns-2">
            {state.tags.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}
        <button type="button" onClick={onClose} className="self-start underline">
          Close
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("batchId", batchId);
        formData.set("fromStrainId", opened.strainId);
        formData.set("toStrainId", toId);
        if (!isWholePop) formData.set("only", "pheno");
        // Sends back the warning that was on screen, so a different one still gets shown.
        formData.set("acceptedWarning", state.warning ?? "");
        setIsResultOld(false);
        startTransition(() => save(formData));
      }}
      onChange={(e) => {
        if ((e.target as Element).getAttribute("name") !== "notes") setIsResultOld(true);
      }}
      className="mt-3 flex w-full flex-col gap-4 border-t border-zinc-200 pt-3 dark:border-zinc-800"
    >
      <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          For a plant that&apos;s really another strain. Every batch of it changes, clones and split batches too. Dates, notes and day counts stay as they are.{hasSeeds && " The seeds it was popped from are of the old strain, so it isn't linked to them or their parents any more."}
        </p>
        {hasPop && (
          <fieldset className="flex flex-col">
            <legend className="text-sm font-medium">Which plants?</legend>
            <label className="flex min-h-11 items-center gap-2">
              <input type="radio" name="which" checked={!isWholePop} onChange={() => setIsWholePop(false)} />
              Only #{phenoNumber}, with its clones
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input type="radio" name="which" checked={isWholePop} onChange={() => setIsWholePop(true)} />
              The whole pop of {opened.strainName}
            </label>
          </fieldset>
        )}
        <FormPick
          label="The right strain"
          placeholder="Pick a strain"
          value={toId}
          choices={strainChoices(strains.filter((s) => s.id !== opened.strainId))}
          disabled={pending}
          onPick={(id) => {
            setToId(id);
            setIsResultOld(true);
          }}
        />
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Why? (optional)</span>
          <textarea name="notes" rows={2} maxLength={MAX_NOTES_LENGTH} className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900" />
        </label>
      </fieldset>
      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      {state.warning && !pending && <p className="text-sm wrap-anywhere text-amber-700 dark:text-amber-500">{state.warning}</p>}
      <TestDatabaseNote />
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900">
          {pending ? "Saving…" : state.warning ? "Yes, change it" : "Change the strain"}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}

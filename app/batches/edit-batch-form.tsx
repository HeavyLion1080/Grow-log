"use client";

import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { batchValues } from "./batch-edit";
import type { StrainOption } from "./batch-form";
import { updateBatch, type UpdateBatchState } from "./edit-actions";
import { FormPick, phenoChoices, strainChoices } from "./form-pick";
import { MaleNote } from "./sex-tags";
import { CutFromPick } from "./cut-from-pick";
import { MAX_NOTES_LENGTH, MAX_PLANT_COUNT } from "./limits";
import type { MotherOption } from "./mothers";
import { TestDatabaseNote } from "./test-database";

const initialState: UpdateBatchState = {};
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

type Props = {
  batch: {
    id: string;
    strainId: string;
    phenoId: string;
    label: string;
    startingPlantCount: number;
    isMother: boolean;
    /** It was split, so it has no plants of its own left. */
    isSplit: boolean;
    /** Started as clones, so it was cut from something (T63). */
    isClone: boolean;
    motherBatchId: string | null;
    /** Plants lost on this batch. */
    lost: number;
  };
  strains: StrainOption[];
  /** The other batches of its pheno. */
  mothers: MotherOption[];
};

/** An Edit button that opens a form with everything about a saved batch that isn't an event. */
export function EditBatch(props: Props) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="mt-2 rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
      >
        Edit
      </button>
    );
  }
  return <EditBatchForm {...props} onClose={() => setIsOpen(false)} />;
}

function EditBatchForm({ batch, strains, mothers, onClose }: Props & { onClose: () => void }) {
  // As it was when the form opened. The page can load a newer batch while it's open.
  const [opened] = useState(batch);
  const [strainId, setStrainId] = useState(opened.strainId);
  const [phenoId, setPhenoId] = useState(opened.phenoId);
  // Text while typing, so the box can be empty.
  const [plantCount, setPlantCount] = useState(String(opened.startingPlantCount));
  const [isMother, setIsMother] = useState(opened.isMother);
  const [motherId, setMotherId] = useState(opened.motherBatchId ?? "");
  // An error or warning is only about the form as it was then.
  const [isResultOld, setIsResultOld] = useState(false);
  const [latest, save, pending] = useSaveAction(
    async (_prev: UpdateBatchState, formData: FormData) => {
      const result = await updateBatch(formData);
      if (result.ok) onClose();
      return result;
    },
    initialState,
  );
  const state = isResultOld ? initialState : latest;

  const phenos = strains.find((s) => s.id === strainId)?.phenos ?? [];
  const left = Number(plantCount) - opened.lost;

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("batchId", opened.id);
        formData.set("opened", batchValues(opened));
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
      {/* Locked while saving, so the answer is always about what's in the form. */}
      <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4">
        <FormPick
          label="Strain"
          placeholder="Pick a strain"
          value={strainId}
          choices={strainChoices(strains)}
          disabled={pending}
          onPick={(picked) => {
            setStrainId(picked);
            // Another strain clears the pheno, and going back brings it back.
            setPhenoId(picked === opened.strainId ? opened.phenoId : "");
          }}
        />

        <div className="flex flex-col gap-1">
          <FormPick
            // Starts over with the strain, so a half-typed number doesn't stay.
            key={strainId}
            label="Pheno"
            name="phenoId"
            placeholder="Pick a pheno"
            value={phenoId}
            choices={phenoChoices(phenos)}
            disabled={pending}
            onPick={setPhenoId}
          />
          {/* The batch's own pheno already has its tag on the page. */}
          {phenoId !== opened.phenoId && <MaleNote sex={phenos.find((p) => p.id === phenoId)?.sex} />}
          <span className="text-sm text-zinc-600 dark:text-zinc-400">
            Not in the list? Add it on the Strains page first.
          </span>
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Label</span>
          <input name="label" required defaultValue={opened.label} className={inputClass} />
        </label>

        {opened.isSplit ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            This batch was split, so change the plant count or mother tag on the new batches.
          </p>
        ) : (
          <>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium">Starting plants</span>
              <input
                name="plantCount"
                type="number"
                min={Math.max(1, Math.min(opened.lost, opened.startingPlantCount))}
                max={MAX_PLANT_COUNT}
                step={1}
                required
                value={plantCount}
                onChange={(e) => setPlantCount(e.target.value)}
                className={`${inputClass} w-28`}
              />
              <span className="text-sm text-zinc-600 dark:text-zinc-400">
                {opened.lost > 0 && left >= 0 && `${opened.lost} lost, ${left} left. `}
                Only change this if the count was wrong. If plants died or were culled, log a loss
                instead.
              </span>
            </label>

            <div className="flex flex-col gap-1 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="isMother"
                  checked={isMother}
                  onChange={(e) => setIsMother(e.target.checked)}
                />
                Mother
              </label>
              {isMother && !opened.isMother && left >= 2 && (
                <p className="text-zinc-600 dark:text-zinc-400">
                  This marks all {left} plants. To keep only some as mothers, use Split on the Batches
                  page.
                </p>
              )}
            </div>
          </>
        )}

        {opened.isClone && phenoId === opened.phenoId && (
          <CutFromPick
            mothers={mothers}
            phenoId={phenoId}
            value={motherId}
            onPick={(id) => {
              setMotherId(id);
              // The long list isn't one of the form's own fields, so it fires no change.
              setIsResultOld(true);
            }}
          />
        )}
        {/* Always sent, also while the box isn't shown, so it's only changed on purpose. */}
        <input type="hidden" name="motherBatchId" value={motherId} />

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Why? (optional)</span>
          <textarea name="notes" rows={2} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
        </label>
      </fieldset>

      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      {state.warning && !pending && (
        <p className="text-sm text-amber-700 dark:text-amber-500">{state.warning}</p>
      )}

      <TestDatabaseNote />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Saving…" : state.warning ? "Save anyway" : "Save"}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}

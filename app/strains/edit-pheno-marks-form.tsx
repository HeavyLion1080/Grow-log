"use client";

import { startTransition, useActionState, useState } from "react";
import type { Origin } from "@/db/origins";
import { nextPhenoNumber, phenoNumbering } from "../batches/pop-numbers";
import { updatePhenoMarks, type UpdatePhenoMarksState } from "./actions";
import { markDiff } from "./pheno-marks";

type Pheno = {
  id: string;
  number: number;
  isKeeper: boolean;
  isCut: boolean;
  /** A batch on it was sown here, so it can't be a cut. */
  isSown: boolean;
};
type Props = { strainId: string; origin: Origin | null; phenos: Pheno[] };

const initialState: UpdatePhenoMarksState = {};

/** On a strain from a cut, everything that wasn't sown is one already (T216). */
const canBeCuts = (origin: Origin | null, phenos: Pheno[]) =>
  origin === "clone" ? [] : phenos.filter((p) => !p.isSown);

/** A button that opens a checkbox per pheno, for marking keepers, and cuts that pops skip. */
export function EditPhenoMarks(props: Props) {
  const [isOpen, setIsOpen] = useState(false);

  if (props.phenos.length === 0) return null;
  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="mt-2 ml-2 rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
      >
        {canBeCuts(props.origin, props.phenos).length > 0 ? "Keepers and cuts" : "Keepers"}
      </button>
    );
  }
  return <EditPhenoMarksForm {...props} onClose={() => setIsOpen(false)} />;
}

function EditPhenoMarksForm({ strainId, origin, phenos, onClose }: Props & { onClose: () => void }) {
  // As they were when the form opened, so only the boxes the grower changed are sent.
  const [opened] = useState(phenos);
  const listed = canBeCuts(origin, opened);
  const [cuts, setCuts] = useState<ReadonlySet<string>>(
    () => new Set(listed.filter((p) => p.isCut).map((p) => p.id)),
  );
  const [state, save, pending] = useActionState(
    async (_prev: UpdatePhenoMarksState, formData: FormData) => {
      const result = await updatePhenoMarks(formData);
      if (result.ok) onClose();
      return result;
    },
    initialState,
  );

  // The question is about the ticks that were sent: changing one drops it.
  const [isWarningOld, setIsWarningOld] = useState(false);
  const warning = isWarningOld ? undefined : state.warning;

  const next = nextPhenoNumber(
    phenoNumbering(
      origin,
      opened.map((p) => ({ ...p, isCut: cuts.has(p.id) })),
      new Set(opened.filter((p) => p.isSown).map((p) => p.id)),
    ),
  );

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const ticked = new Set(new FormData(e.currentTarget).getAll("keeper").map(String));
        const keepers = markDiff(
          opened.map((p) => ({ id: p.id, isTicked: p.isKeeper })),
          ticked,
        );
        const cut = markDiff(
          listed.map((p) => ({ id: p.id, isTicked: p.isCut })),
          cuts,
        );
        const formData = new FormData();
        for (const id of keepers.mark) formData.append("mark", id);
        for (const id of keepers.unmark) formData.append("unmark", id);
        for (const id of cut.mark) formData.append("markCut", id);
        for (const id of cut.unmark) formData.append("unmarkCut", id);
        if ([...formData.keys()].length === 0) {
          onClose();
          return;
        }
        formData.set("strainId", strainId);
        formData.set("acceptedWarning", warning ?? "");
        setIsWarningOld(false);
        startTransition(() => save(formData));
      }}
      onChange={() => setIsWarningOld(true)}
      // Enter on a checkbox would press "Save anyway" while it asks.
      onKeyDown={(e) => {
        if (e.key === "Enter" && warning && e.target instanceof HTMLInputElement) e.preventDefault();
      }}
      className="mt-3 flex flex-col gap-3 border-t border-zinc-200 pt-3 text-sm dark:border-zinc-800"
    >
      <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
        <legend className="mb-1 text-zinc-600 dark:text-zinc-400">Keepers</legend>
        {opened.map((p) => (
          <label key={p.id} className="flex items-center gap-1">
            <input type="checkbox" name="keeper" value={p.id} defaultChecked={p.isKeeper} />#
            {p.number}
          </label>
        ))}
      </fieldset>

      {listed.length > 0 && (
        <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
          <legend className="mb-1 text-zinc-600 dark:text-zinc-400">
            Outside cuts: bought or given to you, not from your own seeds
          </legend>
          {listed.map((p) => (
            <label key={p.id} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={cuts.has(p.id)}
                onChange={(e) => {
                  const ticked = new Set(cuts);
                  if (e.target.checked) ticked.add(p.id);
                  else ticked.delete(p.id);
                  setCuts(ticked);
                }}
              />
              #{p.number}
            </label>
          ))}
          <p className="w-full text-zinc-600 dark:text-zinc-400">
            Seed pops skip a cut&apos;s number instead of going on after it.
            {next !== undefined && ` The next pop starts at #${next}.`}
          </p>
        </fieldset>
      )}

      {warning && !pending && (
        <p role="alert" className="text-amber-700 dark:text-amber-500">
          {warning}
        </p>
      )}
      {state.error && !pending && <p className="text-red-600">{state.error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Saving…" : warning ? "Save anyway" : "Save"}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}

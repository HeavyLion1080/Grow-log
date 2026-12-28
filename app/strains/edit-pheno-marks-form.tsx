"use client";

import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import type { Origin } from "@/db/origins";
import { DROP_REASONS, type Decision } from "@/db/pheno-decisions";
import { DetailPick } from "../batches/see-inputs";
import { tickedDecision } from "../phenos/pheno-status";
import { nextPhenoNumber, phenoNumbering } from "../batches/pop-numbers";
import { updatePhenoMarks, type UpdatePhenoMarksState } from "./actions";
import { markDiff } from "./pheno-marks";
import { numberList } from "./pheno-range";

type Pheno = {
  id: string;
  number: number;
  /** Keeper, candidate, dropped or undecided (T72). */
  status: Decision;
  isCut: boolean;
  /** A batch on it was sown here, so it can't be a cut. */
  isSown: boolean;
};
type Props = { strainId: string; origin: Origin | null; phenos: Pheno[] };

const initialState: UpdatePhenoMarksState = {};

/** On a strain from a cut, everything that wasn't sown is one already (T216). */
const canBeCuts = (origin: Origin | null, phenos: Pheno[]) =>
  origin === "clone" ? [] : phenos.filter((p) => !p.isSown);

/** A button that opens checkboxes per pheno, for keepers, candidates (T72) and cuts that pops skip. */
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
        {canBeCuts(props.origin, props.phenos).length > 0 ? "Keepers, candidates and cuts" : "Keepers and candidates"}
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
  const withStatus = (status: Decision) => () => new Set(opened.filter((p) => p.status === status).map((p) => p.id));
  const [keepers, setKeepers] = useState<ReadonlySet<string>>(withStatus("keeper"));
  const [candidates, setCandidates] = useState<ReadonlySet<string>>(withStatus("candidate"));
  const [unticked, setUnticked] = useState<"dropped" | "undecided">("dropped");
  const changes = opened.flatMap((p) => {
    const now = tickedDecision(p.status, keepers.has(p.id), candidates.has(p.id), unticked);
    return now ? [{ ...p, now }] : [];
  });
  const letGo = changes.filter((p) => p.now === "dropped" || p.now === "undecided");
  const [state, save, pending] = useSaveAction(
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
        const cut = markDiff(
          listed.map((p) => ({ id: p.id, isTicked: p.isCut })),
          cuts,
        );
        const typed = new FormData(e.currentTarget);
        const formData = new FormData();
        // With what each was when the form opened, so one changed on another device since is refused.
        for (const p of changes) formData.append("decide", `${p.id}:${p.status}:${p.now}`);
        for (const id of cut.mark) formData.append("markCut", id);
        for (const id of cut.unmark) formData.append("unmarkCut", id);
        if ([...formData.keys()].length === 0) {
          onClose();
          return;
        }
        for (const name of ["detail", "detailText"]) formData.set(name, String(typed.get(name) ?? ""));
        for (const p of changes) formData.set(`reason-${p.id}`, String(typed.get(`reason-${p.id}`) ?? ""));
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
      {(
        [
          ["Keepers", keepers, setKeepers],
          ["Candidates: maybe a keeper, not sure yet", candidates, setCandidates],
        ] as const
      ).map(([name, ticked, setTicked]) => (
        <fieldset key={name} className="flex flex-wrap gap-x-4 gap-y-2">
          <legend className="mb-1 text-zinc-600 dark:text-zinc-400">{name}</legend>
          {opened.map((p) => (
            <label key={p.id} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={ticked.has(p.id)}
                onChange={(e) => {
                  const next = new Set(ticked);
                  if (e.target.checked) next.add(p.id);
                  else next.delete(p.id);
                  setTicked(next);
                }}
              />
              #{p.number}
            </label>
          ))}
        </fieldset>
      ))}
      {letGo.length > 0 && (
        <fieldset className="flex flex-col">
          <legend>{numberList(letGo.map((p) => p.number))}, unticked:</legend>
          {(
            [
              ["dropped", "Dropped, not worth keeping"],
              ["undecided", "Undecided, or it was ticked by mistake"],
            ] as const
          ).map(([value, name]) => (
            <label key={value} className="flex min-h-11 items-center gap-2">
              <input type="radio" name="unticked" checked={unticked === value} onChange={() => setUnticked(value)} />
              {name}
            </label>
          ))}
          {unticked === "dropped" && (
            <DetailPick label="Why? (optional)" empty="No reason" choices={DROP_REASONS} required={false} />
          )}
          {unticked === "dropped" && letGo.length > 1 && (
            <details>
              <summary>Another reason for some of them</summary>
              <div className="flex flex-col gap-2 pt-1">
                {letGo.map((p) => (
                  <label key={p.id} className="flex items-center gap-2">
                    <span className="w-12">#{p.number}</span>
                    <select name={`reason-${p.id}`} className="min-w-0 rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900">
                      <option value="">Same as above</option>
                      {DROP_REASONS.map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </details>
          )}
        </fieldset>
      )}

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

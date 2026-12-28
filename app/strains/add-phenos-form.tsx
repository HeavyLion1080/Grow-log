"use client";

import Link from "next/link";
import { startTransition, useState, type ReactNode } from "react";
import { useSaveAction } from "@/app/save-form";
import { addPhenos, type AddPhenosState } from "./actions";
import { PHENO_SEXES, SEX_NAMES } from "@/db/pheno-sex";
import { exampleRange, nextPhenoNumber, type PhenoNumbering } from "../batches/pop-numbers";
import { tapLinkClass } from "../tap-size";
import { numberList, phenoNumbers } from "./pheno-range";

const initialState: AddPhenosState = {};
const inputClass =
  "rounded border border-zinc-300 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900";

/**
 * Adds phenos to a saved strain: a range from a second seed pack, or a list of cuts that come with
 * their own numbers (T92). `numbering` is where its next new number comes from (T206). `children` go in
 * the same fold: the form that removes phenos (T159).
 */
export function AddPhenosForm({
  strainId,
  numbering,
  asksForCuts,
  title = "Add or remove phenos",
  startsOpen = false,
  phenoIds = [],
  children,
}: {
  strainId: string;
  numbering: PhenoNumbering;
  /** Not on a strain from a cut, where every number that wasn't sown is one (T216). */
  asksForCuts: boolean;
  title?: string;
  startsOpen?: boolean;
  /** The strain's phenos, to offer "Log its clones" after adding one cut while it's still there. Left out in setup. */
  phenoIds?: string[];
  children?: ReactNode;
}) {
  // Only how it starts: it stays open after a save, so "Added" can be read.
  const [isOpen] = useState(startsOpen);
  const [typed, setTyped] = useState("");
  const [isCut, setIsCut] = useState(false);
  const [sex, setSex] = useState("");
  const [state, save, pending] = useSaveAction(
    async (_prev: AddPhenosState, formData: FormData) => {
      const result = await addPhenos(_prev, formData);
      if (result.added) {
        setTyped("");
        setIsCut(false);
        setSex("");
      }
      return result;
    },
    initialState,
  );
  // The question is about what was sent: typing or ticking something else drops it.
  const [askedFor, setAskedFor] = useState<string>();
  const warning = state.warning && askedFor === typed && !isCut ? state.warning : undefined;
  const next = nextPhenoNumber(numbering);
  const example = exampleRange(numbering);
  const numbers = typed.trim() ? phenoNumbers(typed) : undefined;

  return (
    <details open={isOpen} className="mt-2 text-sm">
      <summary className="cursor-pointer text-zinc-600 dark:text-zinc-400">
        {title}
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
            {next !== undefined && `Next new number: #${next}. `}Type a range like {example}, or a
            list like 1, 7, 17 for cuts that come with their own numbers.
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
            placeholder={example}
            className={`${inputClass} w-56`}
          />
        </label>
        {asksForCuts && (
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              name="isCut"
              checked={isCut}
              onChange={(e) => setIsCut(e.target.checked)}
            />
            Outside cuts: bought or given to you, not from your own seeds
          </label>
        )}
        <label className="flex flex-col gap-1 self-start">
          <span>Male or female (optional)</span>
          <select name="sex" value={sex} onChange={(e) => setSex(e.target.value)} className={inputClass}>
            <option value="">Not known yet</option>
            {PHENO_SEXES.map((s) => (
              <option key={s} value={s}>
                {SEX_NAMES[s]}
              </option>
            ))}
          </select>
        </label>
        {Array.isArray(numbers) && !warning && (
          <p className="text-zinc-600 dark:text-zinc-400">
            Adds {numberList(numbers)}.
            {isCut && ` Seed pops skip ${numbers.length === 1 ? "it" : "them"}.`}
          </p>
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
      {state.added && !pending && (
        <p className="mt-1 text-green-700">
          {state.added}
          {state.cutPhenoId && phenoIds.includes(state.cutPhenoId) && (
            <>
              {" "}
              <Link href={`/batches?cut=${state.cutPhenoId}`} className={tapLinkClass}>
                Log its clones
              </Link>
            </>
          )}
        </p>
      )}
      {children}
    </details>
  );
}

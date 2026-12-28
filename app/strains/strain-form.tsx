"use client";

import Link from "next/link";
import { startTransition, useEffect, useRef, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import type { Origin } from "@/db/origins";
import { Added, CancelAdd, useAddForm } from "../add-menu";
import { createStrain, type CreateStrainState } from "./actions";
import { StrainFields } from "./strain-fields";
import { tapLinkClass } from "../tap-size";

const initialState: CreateStrainState = {};
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/** `isSetup` leaves out the links to the Batches page: setup adds the plants itself (T13d). */
export function StrainForm({ isSetup = false }: { isSetup?: boolean }) {
  const formRef = useRef<HTMLFormElement>(null);
  // From the Strains page's menu (T303), what it says after a save takes the form's place.
  const add = useAddForm();
  const [isAdded, setIsAdded] = useState(false);
  const [state, save, pending] = useSaveAction(async (prev: CreateStrainState, formData: FormData) => {
    const result = await createStrain(prev, formData);
    if (result.ok && add) {
      add.saved();
      setIsAdded(true);
    }
    return result;
  }, initialState);
  // Seed or Clone (T180): the pheno number is only for a cut.
  const [origin, setOrigin] = useState<Origin>();
  // A browser that restores the form on Back can tick a radio without telling React.
  useEffect(() => {
    const checked = formRef.current?.querySelector<HTMLInputElement>("input[name=origin]:checked");
    if (checked) setOrigin(checked.value as Origin);
  }, []);

  // After a strain is saved, a new, empty form. Not reset(): React doesn't notice it, so picking
  // Clone twice in a row wouldn't show the pheno number the second time.
  const [formKey, setFormKey] = useState(0);
  const [lastState, setLastState] = useState(state);
  if (state !== lastState) {
    setLastState(state);
    if (state.ok) {
      setOrigin(undefined);
      setFormKey((n) => n + 1);
    }
  }

  const message = (
    <p className="text-sm text-green-700">
      Strain added.
      {!isSetup && state.added?.origin === "seed" && (
        <>
          {" "}
          <Link href={`/batches?pop=${state.added.id}`} className={tapLinkClass}>
            Make batches from this strain
          </Link>{" "}
          with Pop seeds.
        </>
      )}
      {!isSetup && state.added?.cutPhenoId && (
        <>
          {" "}
          <Link href={`/batches?cut=${state.added.cutPhenoId}`} className={tapLinkClass}>
            Log its clones
          </Link>
        </>
      )}
    </p>
  );
  if (isAdded && !pending) {
    return (
      <Added again="Add another strain" onAgain={() => setIsAdded(false)}>
        {message}
      </Added>
    );
  }

  return (
    <form
      key={formKey}
      ref={formRef}
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => save(formData));
      }}
      className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
    >
      <StrainFields onOriginChange={setOrigin} />

      {origin === undefined && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Pick where it came from.</p>
      )}
      {origin === "seed" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          No phenos yet: Pop seeds makes them when you sow, numbered #1, #2… in the order they&apos;re
          sown, across every pack of this strain. A number is never used twice.
        </p>
      )}

      {/* Only for a cut. Disabled, not removed, for a seed, so nothing in it is sent and what was
          typed comes back on switching to Clone (T180). */}
      <fieldset
        disabled={origin !== "clone"}
        hidden={origin !== "clone"}
        className="flex flex-col gap-2"
      >
        {/* One number (T204): a cut is one plant's pheno. More cuts of it go under Add phenos. */}
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Pheno number</span>
          <span className="text-sm text-zinc-600 dark:text-zinc-400">
            The number the cut came with, e.g. 41 for Gelato 41. No number? Use 1.
          </span>
          <input
            name="pheno_number"
            // Not type="number": that drops what isn't a digit, so "1 to 10" would become 110.
            type="text"
            inputMode="numeric"
            pattern="\s*#?[0-9]+\s*"
            title="One number, e.g. 41"
            autoComplete="off"
            required
            className={`${inputClass} w-28`}
          />
        </label>
        <label className="flex items-center gap-2 self-start text-sm">
          <input type="checkbox" name="pheno_keeper" value={0} />
          Keeper
        </label>
      </fieldset>

      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      {!add && state.ok && !pending && message}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="self-start rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Adding…" : "Add strain"}
        </button>
        <CancelAdd pending={pending} />
      </div>
    </form>
  );
}

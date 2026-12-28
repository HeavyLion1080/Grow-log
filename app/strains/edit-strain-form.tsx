"use client";

import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import type { Strain } from "@/db/schema";
import { BatchNames } from "../batches/batch-names";
import { TestDatabaseNote } from "../batches/test-database";
import { updateStrain, type UpdateStrainState } from "./actions";
import { StrainFields } from "./strain-fields";
import { strainValues } from "./strain-values";

const initialState: UpdateStrainState = {};

/** An Edit button that opens a form with everything about a saved strain except its phenos. */
export function EditStrain({ strain }: { strain: Strain }) {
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
  return <EditStrainForm strain={strain} onClose={() => setIsOpen(false)} />;
}

function EditStrainForm({ strain, onClose }: { strain: Strain; onClose: () => void }) {
  // As it was when the form opened. The page can load a newer strain while it's open.
  const [opened] = useState(strain);
  // A warning is only about the checkbox as it was then.
  const [isWarningOld, setIsWarningOld] = useState(false);
  const [state, save, pending] = useSaveAction(
    async (_prev: UpdateStrainState, formData: FormData) => {
      const result = await updateStrain(formData);
      if (result.ok) onClose();
      return result;
    },
    initialState,
  );
  const [origin, setOrigin] = useState(opened.origin);
  const warning = isWarningOld ? undefined : state.warning;

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("strainId", opened.id);
        formData.set("opened", strainValues(opened));
        // Sends back the warning that was on screen, so a different one still gets shown.
        formData.set("acceptedWarning", warning ?? "");
        setIsWarningOld(false);
        startTransition(() => save(formData));
      }}
      onChange={(e) => {
        if ((e.target as Element).getAttribute("name") === "isAutoflower") setIsWarningOld(true);
      }}
      className="mt-3 flex flex-col gap-4 border-t border-zinc-200 pt-3 dark:border-zinc-800"
    >
      <StrainFields strain={opened} onOriginChange={setOrigin} />
      {/* Seed and not set number the same way. */}
      {(origin === "clone") !== (opened.origin === "clone") && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {origin === "clone"
            ? "Seed pops will go on after its last pheno that was sown here, or start at #1 if none were. The others count as cuts and keep their numbers."
            : "Seed pops will go on after its highest pheno number. For a cut you got from someone, tick it under Keepers and cuts after, so pops skip it instead."}
        </p>
      )}

      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      {warning && !pending && (
        <div className="flex flex-col gap-1 text-sm text-amber-700 dark:text-amber-500">
          <p>{warning}</p>
          <p>
            <BatchNames batches={state.affected ?? []} />
          </p>
        </div>
      )}

      {/* Changing the autoflower checkbox logs flips again, so this form saves events too. */}
      <TestDatabaseNote />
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

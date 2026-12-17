"use client";

import { startTransition, useActionState, useState } from "react";
import { updateKeepers, type UpdateKeepersState } from "./actions";
import { keeperDiff } from "./keepers";

type Pheno = { id: string; number: number; isKeeper: boolean };

const initialState: UpdateKeepersState = {};

/** A Keepers button that opens a checkbox per pheno, for marking and unmarking keepers. */
export function EditKeepers({ strainId, phenos }: { strainId: string; phenos: Pheno[] }) {
  const [isOpen, setIsOpen] = useState(false);

  if (phenos.length === 0) return null;
  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="mt-2 ml-2 rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
      >
        Keepers
      </button>
    );
  }
  return <EditKeepersForm strainId={strainId} phenos={phenos} onClose={() => setIsOpen(false)} />;
}

function EditKeepersForm({
  strainId,
  phenos,
  onClose,
}: {
  strainId: string;
  phenos: Pheno[];
  onClose: () => void;
}) {
  // As they were when the form opened, so only the boxes the grower changed are sent.
  const [opened] = useState(phenos);
  const [state, save, pending] = useActionState(
    async (_prev: UpdateKeepersState, formData: FormData) => {
      const result = await updateKeepers(formData);
      if (result.ok) onClose();
      return result;
    },
    initialState,
  );

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const ticked = new Set(new FormData(e.currentTarget).getAll("keeper").map(String));
        const { mark, unmark } = keeperDiff(opened, ticked);
        if (mark.length + unmark.length === 0) {
          onClose();
          return;
        }
        const formData = new FormData();
        formData.set("strainId", strainId);
        for (const id of mark) formData.append("mark", id);
        for (const id of unmark) formData.append("unmark", id);
        startTransition(() => save(formData));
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

      {state.error && !pending && <p className="text-red-600">{state.error}</p>}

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

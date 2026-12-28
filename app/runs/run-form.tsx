"use client";

import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { CancelAdd, useAddForm } from "../add-menu";
import { createRun, removeRun, renameRun, type RunState } from "./actions";
import { MAX_RUN_NAME } from "./run-checks";

const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";
const saveClass =
  "self-start rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900";
const quietClass = "rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";

/** Adds a run, then opens it, since batches are added on its page. */
export function RunForm() {
  const router = useRouter();
  const add = useAddForm();
  const [state, save, pending] = useSaveAction(async (_prev: RunState, formData: FormData) => {
    const result = await createRun(formData);
    if (result.id) {
      // Next keeps this page, so Back would show the form with the old name.
      add?.close();
      router.push(`/runs/${result.id}`);
    }
    return result;
  }, {});

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => save(formData));
      }}
      className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
    >
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Name of a new run</span>
        <input name="name" required maxLength={MAX_RUN_NAME} placeholder="Winter 1" className={inputClass} />
      </label>
      {state.error && !pending && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={saveClass}>
          {pending ? "Adding…" : "Add run"}
        </button>
        <CancelAdd pending={pending} />
      </div>
    </form>
  );
}

/** Rename, and Remove once the run is empty. */
export function EditRun({ id, name, isEmpty }: { id: string; name: string; isEmpty: boolean }) {
  const [open, setOpen] = useState<"rename" | "remove">();
  return (
    <div className="flex flex-col gap-3">
      {!open && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setOpen("rename")} className={quietClass}>
            Rename
          </button>
          {isEmpty && (
            <button type="button" onClick={() => setOpen("remove")} className={quietClass}>
              Remove run
            </button>
          )}
        </div>
      )}
      {open === "rename" && <RenameRun id={id} name={name} onClose={() => setOpen(undefined)} />}
      {open === "remove" && <RemoveRun id={id} name={name} onClose={() => setOpen(undefined)} />}
    </div>
  );
}

function RenameRun({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  // The name when the form opened, so a rename on another phone isn't overwritten unseen.
  const [opened] = useState(name);
  const [state, save, pending] = useSaveAction(async (_prev: RunState, formData: FormData) => {
    const result = await renameRun(formData);
    if (result.ok) onClose();
    return result;
  }, {});
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("runId", id);
        formData.set("opened", opened);
        startTransition(() => save(formData));
      }}
      className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
    >
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Name</span>
        <input name="name" required maxLength={MAX_RUN_NAME} defaultValue={opened} className={inputClass} />
      </label>
      {state.error && !pending && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={saveClass}>
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}

function RemoveRun({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const router = useRouter();
  const [state, remove, pending] = useSaveAction(async () => {
    const result: RunState = await removeRun(id);
    if (result.ok) router.replace("/runs");
    return result;
  }, {} as RunState);
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800">
      <p>Remove the run &quot;{name}&quot;? It has no batches in it.</p>
      {state.error && !pending && (
        <p role="alert" className="text-red-600">
          {state.error}
        </p>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() => startTransition(() => remove())}
        className={saveClass}
      >
        {pending ? "Removing…" : "Remove run"}
      </button>
      <button type="button" onClick={onClose} disabled={pending} className="self-start underline">
        Cancel
      </button>
    </div>
  );
}

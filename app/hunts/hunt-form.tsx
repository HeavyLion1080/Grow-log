"use client";

import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { CancelAdd, useAddForm } from "../add-menu";
import { createHunt, removeHunt, renameHunt, type HuntState } from "./actions";
import { MAX_HUNT_NAME } from "./hunt-checks";

const inputClass = "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";
const saveClass =
  "self-start rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900";
const quietClass = "rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";

function ErrorLine({ state, pending }: { state: HuntState; pending: boolean }) {
  if (!state.error || pending) return null;
  return (
    <p role="alert" className="text-sm text-red-600">
      {state.error}
    </p>
  );
}

/** Adds a hunt, then opens it, since batches are added on its page. */
export function HuntForm() {
  const router = useRouter();
  const add = useAddForm();
  const [state, save, pending] = useSaveAction(async (_prev: HuntState, formData: FormData) => {
    const result = await createHunt(formData);
    if (result.id) {
      // Next keeps this page, so Back would show the form with the old name.
      add?.close();
      router.push(`/hunts/${result.id}`);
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
        <span className="text-sm font-medium">Name of a new hunt</span>
        <input name="name" required maxLength={MAX_HUNT_NAME} placeholder="Winter hunt" className={inputClass} />
      </label>
      <ErrorLine state={state} pending={pending} />
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={saveClass}>
          {pending ? "Adding…" : "Add hunt"}
        </button>
        <CancelAdd pending={pending} />
      </div>
    </form>
  );
}

/** Rename, and Remove once the hunt is empty. */
export function EditHunt({ id, name, isEmpty }: { id: string; name: string; isEmpty: boolean }) {
  const [open, setOpen] = useState<"rename" | "remove">();
  const onClose = () => setOpen(undefined);
  if (open === "rename") return <RenameHunt id={id} name={name} onClose={onClose} />;
  if (open === "remove") return <RemoveHunt id={id} name={name} onClose={onClose} />;
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => setOpen("rename")} className={quietClass}>
        Rename
      </button>
      {isEmpty && (
        <button type="button" onClick={() => setOpen("remove")} className={quietClass}>
          Remove hunt
        </button>
      )}
    </div>
  );
}

function RenameHunt({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  // The name when the form opened, so a rename on another phone isn't overwritten unseen.
  const [opened] = useState(name);
  const [state, save, pending] = useSaveAction(async (_prev: HuntState, formData: FormData) => {
    const result = await renameHunt(formData);
    if (result.ok) onClose();
    return result;
  }, {});
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("huntId", id);
        formData.set("opened", opened);
        startTransition(() => save(formData));
      }}
      className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
    >
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Name</span>
        <input name="name" required maxLength={MAX_HUNT_NAME} defaultValue={opened} className={inputClass} />
      </label>
      <ErrorLine state={state} pending={pending} />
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

function RemoveHunt({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const router = useRouter();
  const [state, remove, pending] = useSaveAction(async () => {
    const result: HuntState = await removeHunt(id);
    if (result.ok) router.replace("/hunts");
    return result;
  }, {} as HuntState);
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800">
      <p>Remove the hunt &quot;{name}&quot;? It has no batches in it.</p>
      <ErrorLine state={state} pending={pending} />
      <button type="button" disabled={pending} onClick={() => startTransition(() => remove())} className={saveClass}>
        {pending ? "Removing…" : "Remove hunt"}
      </button>
      <button type="button" onClick={onClose} disabled={pending} className="self-start underline">
        Cancel
      </button>
    </div>
  );
}

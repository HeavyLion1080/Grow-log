"use client";

import { startTransition, useActionState, useState } from "react";
import { removeTable, type RoomState, updateTable } from "./actions";
import { RemoveButton } from "./remove-button";
import { tableValues } from "./room-values";
import { inputClass, TableFields } from "./table-fields";
import { gridOf } from "./zone-labels";

const initialState: RoomState = {};
type Table = { id: string; name: string; zones: { label: string }[] };

/** An Edit button that opens a form to fix a table's name, rows and columns, or remove it. */
export function EditTable({ table }: { table: Table }) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <button type="button" onClick={() => setIsOpen(true)} className="text-sm underline">
        Edit
      </button>
    );
  }
  return <EditTableForm table={table} onClose={() => setIsOpen(false)} />;
}

function EditTableForm({ table, onClose }: { table: Table; onClose: () => void }) {
  // As it was when the form opened. The page can load a newer table while it's open.
  const [opened] = useState(table);
  const [state, save, pending] = useActionState(async (_prev: RoomState, formData: FormData) => {
    const result = await updateTable(formData);
    if (result.ok) onClose();
    return result;
  }, initialState);
  const labels = opened.zones.map((z) => z.label);
  const grid = gridOf(labels);
  const values = tableValues({ name: opened.name, labels });

  return (
    <div className="my-2 flex flex-col gap-4 border-y border-zinc-200 py-3 dark:border-zinc-800">
      <form
        // Not action={save}: React clears the form after an action, even a failed one.
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          formData.set("tableId", opened.id);
          formData.set("opened", values);
          startTransition(() => save(formData));
        }}
        className="flex flex-col gap-4"
      >
        {grid ? (
          <TableFields startName={opened.name} saved={{ grid, labels }} />
        ) : (
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Table name</span>
            <input name="tableName" required defaultValue={opened.name} className={inputClass} />
            <span className="text-xs text-zinc-500">
              Its zones were labeled by hand, so only the name can be changed.
            </span>
          </label>
        )}

        <p className="text-xs text-zinc-500">
          This fixes the table, so the new name shows on past entries too. For a different table,
          add a new one.
        </p>

        {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}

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

      <RemoveButton
        what="table"
        confirmText={`Remove ${opened.name} and its zones? This only works if no batch has ever been in it.`}
        remove={() => {
          const formData = new FormData();
          formData.set("tableId", opened.id);
          formData.set("opened", values);
          return removeTable(formData);
        }}
      />
    </div>
  );
}

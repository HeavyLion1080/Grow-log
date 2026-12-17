"use client";

import { startTransition, useActionState, useState } from "react";
import { type RoomState, updateTable } from "./actions";
import { tableValues } from "./room-values";
import { TableFields, TableNameField } from "./table-fields";
import { gridOf } from "./zone-labels";

const initialState: RoomState = {};
type Table = { id: string; name: string; zones: { label: string }[] };

/** An Edit table button that opens the form. Closing the form clears it. */
export function EditTable({ table }: { table: Table }) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="ml-2 text-zinc-500 underline"
      >
        Edit
      </button>
    );
  }
  return <EditTableForm table={table} onClose={() => setIsOpen(false)} />;
}

function EditTableForm({ table, onClose }: { table: Table; onClose: () => void }) {
  // As it was when the form opened, so a change made since (e.g. in another tab) is refused.
  const [opened] = useState(() => tableValues(table));
  const [current] = useState(() => gridOf(table.zones.map((z) => z.label)));
  const [state, save, pending] = useActionState(async (_prev: RoomState, formData: FormData) => {
    const result = await updateTable(formData);
    if (result.ok) onClose();
    return result;
  }, initialState);

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("tableId", table.id);
        formData.set("opened", opened);
        startTransition(() => save(formData));
      }}
      className="my-3 flex flex-col gap-3 border-y border-zinc-200 py-3 text-base text-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
    >
      {current ? (
        <TableFields startName={table.name} current={current} />
      ) : (
        <>
          <TableNameField startName={table.name} />
          <p className="text-xs text-zinc-500">
            This table&apos;s zones were labeled by hand, so only its name can be changed.
          </p>
        </>
      )}

      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Saving…" : "Save table"}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}

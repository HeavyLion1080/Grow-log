"use client";

import { startTransition, useActionState, useState } from "react";
import { createTable, type RoomState } from "./actions";
import { NewTableList } from "./new-table-list";
import { steppedName } from "./new-tables";

const initialState: RoomState = {};
type Props = {
  roomId: string;
  /** The names of the room's tables, oldest first, to step the new names on from the last one. */
  roomTables: string[];
  /** The last table's rows and columns, if its zones are a grid. */
  lastGrid?: { rows: number; columns: number };
};

/** An Add table button that opens the form. Closing the form clears it. */
export function AddTable(props: Props) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="mt-2 rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
      >
        Add table
      </button>
    );
  }
  return <AddTableForm {...props} onClose={() => setIsOpen(false)} />;
}

/** One or more new tables for a room, all saved together. */
function AddTableForm({ roomId, roomTables, lastGrid, onClose }: Props & { onClose: () => void }) {
  const [count, setCount] = useState(1);
  const [state, save, pending] = useActionState(async (_prev: RoomState, formData: FormData) => {
    const result = await createTable(formData);
    if (result.ok) onClose();
    return result;
  }, initialState);

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("roomId", roomId);
        startTransition(() => save(formData));
      }}
      className="mt-3 flex flex-col gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800"
    >
      <NewTableList
        startName={steppedName(roomTables)}
        startGrid={
          lastGrid && { rows: String(lastGrid.rows), columns: String(lastGrid.columns) }
        }
        roomTables={roomTables}
        legend={{ alone: "New table", numbered: "New table" }}
        pending={pending}
        onCountChange={setCount}
      />

      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Adding…" : count === 1 ? "Add table" : `Add ${count} tables`}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}

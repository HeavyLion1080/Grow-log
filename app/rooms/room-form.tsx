"use client";

import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { ROOM_TYPES } from "@/db/room-types";
import { Added, CancelAdd, useAddForm } from "../add-menu";
import { createRoom, type RoomState } from "./actions";
import { NewTableList } from "./new-table-list";
import { inputClass } from "./table-fields";

type SavedState = RoomState & { tableCount?: number };
const initialState: SavedState = {};

/** Adds a room with one or more tables, all saved together. */
export function RoomForm() {
  // Goes up after every saved room, to start over with an empty form.
  const [savedCount, setSavedCount] = useState(0);

  // From the Rooms page's menu (T303), what it says after a save takes the form's place.
  const add = useAddForm();
  const [isAdded, setIsAdded] = useState(false);

  const [state, save, pending] = useSaveAction(async (_prev: SavedState, formData: FormData): Promise<SavedState> => {
    const result = await createRoom(formData);
    if (!result.ok) return result;
    setSavedCount((n) => n + 1);
    if (add) {
      add.saved();
      setIsAdded(true);
    }
    return { ...result, tableCount: formData.getAll("tableName").length };
  }, initialState);

  const message = (
    <p className="text-sm text-green-700">
      {state.tableCount && state.tableCount > 1
        ? `Room added with ${state.tableCount} tables.`
        : "Room added."}
    </p>
  );
  if (isAdded && !pending) {
    return (
      <Added again="Add another room" onAgain={() => setIsAdded(false)}>
        {message}
      </Added>
    );
  }

  return (
    <form
      key={savedCount}
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => save(formData));
      }}
      className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
    >
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Room name</span>
        <input name="name" required placeholder="Flower room 1" className={inputClass} />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Type</span>
        <select name="type" required defaultValue="veg" className={inputClass}>
          {ROOM_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>

      <NewTableList
        countLabel="How many tables?"
        legend={{ alone: "First table", numbered: "Table" }}
        pending={pending}
      />

      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      {!add && state.ok && !pending && message}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="self-start rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Adding…" : "Add room"}
        </button>
        <CancelAdd pending={pending} />
      </div>
    </form>
  );
}

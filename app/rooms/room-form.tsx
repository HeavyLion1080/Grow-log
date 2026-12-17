"use client";

import { startTransition, useActionState, useState } from "react";
import { ROOM_TYPES } from "@/db/room-types";
import { createRoom, type RoomState } from "./actions";
import { inputClass, TableFields } from "./table-fields";

const initialState: RoomState = {};

/** Adds a room with its first table. */
export function RoomForm() {
  // Goes up after every saved room, to start over with an empty form.
  const [savedCount, setSavedCount] = useState(0);
  const [state, save, pending] = useActionState(async (_prev: RoomState, formData: FormData) => {
    const result = await createRoom(formData);
    if (result.ok) setSavedCount((n) => n + 1);
    return result;
  }, initialState);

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

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 font-medium">First table</legend>
        <TableFields startName="Table 1" />
      </fieldset>

      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && !pending && <p className="text-sm text-green-700">Room added.</p>}

      <button
        type="submit"
        disabled={pending}
        className="self-start rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
      >
        {pending ? "Adding…" : "Add room"}
      </button>
    </form>
  );
}

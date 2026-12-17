"use client";

import { startTransition, useActionState, useState } from "react";
import { ROOM_TYPES } from "@/db/room-types";
import { type RoomState, updateRoom } from "./actions";
import { roomValues } from "./room-values";
import { inputClass } from "./table-fields";

const initialState: RoomState = {};
type Room = { id: string; name: string; type: string };

/** An Edit room button that opens the form. Closing the form clears it. */
export function EditRoom({ room }: { room: Room }) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="ml-auto text-sm text-zinc-500 underline"
      >
        Edit room
      </button>
    );
  }
  return <EditRoomForm room={room} onClose={() => setIsOpen(false)} />;
}

function EditRoomForm({ room, onClose }: { room: Room; onClose: () => void }) {
  // As it was when the form opened, so a change made since (e.g. in another tab) is refused.
  const [opened] = useState(() => roomValues(room));
  const [state, save, pending] = useActionState(async (_prev: RoomState, formData: FormData) => {
    const result = await updateRoom(formData);
    if (result.ok) onClose();
    return result;
  }, initialState);

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("roomId", room.id);
        formData.set("opened", opened);
        startTransition(() => save(formData));
      }}
      className="mt-3 flex w-full flex-col gap-3 border-y border-zinc-200 py-3 dark:border-zinc-800"
    >
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Room name</span>
        <input name="name" required defaultValue={room.name} className={inputClass} />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Type</span>
        <select name="type" required defaultValue={room.type} className={inputClass}>
          {ROOM_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>

      <p className="text-xs text-zinc-500">
        Use this to fix a name or type. The new name also shows on every batch that was ever in this room, so if the room is now used for something else, add a new room instead.
      </p>

      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Saving…" : "Save room"}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}

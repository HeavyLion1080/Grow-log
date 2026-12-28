"use client";

import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { ROOM_TYPES } from "@/db/room-types";
import { removeRoom, type RoomState, updateRoom } from "./actions";
import { HideButton } from "./hide-button";
import { RemoveButton } from "./remove-button";
import { roomTables, roomValues } from "./room-values";
import { inputClass } from "./table-fields";

const initialState: RoomState = {};
type Room = { id: string; name: string; type: string; tables: { id: string; name: string }[] };

/** An Edit button that opens a form to fix a room's name or type, or remove it. */
export function EditRoom({ room }: { room: Room }) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="rounded border border-zinc-300 px-2 py-0.5 text-sm dark:border-zinc-700"
      >
        Edit
      </button>
    );
  }
  return <EditRoomForm room={room} onClose={() => setIsOpen(false)} />;
}

function EditRoomForm({ room, onClose }: { room: Room; onClose: () => void }) {
  // As it was when the form opened. The page can load a newer room while it's open.
  const [opened] = useState(room);
  const [state, save, pending] = useSaveAction(async (_prev: RoomState, formData: FormData) => {
    const result = await updateRoom(formData);
    if (result.ok) onClose();
    return result;
  }, initialState);
  const tableCount = opened.tables.length;

  return (
    <div className="mt-3 flex w-full flex-col gap-4 border-t border-zinc-200 pt-3 dark:border-zinc-800">
      <form
        // Not action={save}: React clears the form after an action, even a failed one.
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          formData.set("roomId", opened.id);
          formData.set("opened", roomValues(opened));
          startTransition(() => save(formData));
        }}
        className="flex flex-col gap-4"
      >
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Room name</span>
          <input name="name" required defaultValue={opened.name} className={inputClass} />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Type</span>
          <select name="type" required defaultValue={opened.type} className={inputClass}>
            {ROOM_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>

        <p className="text-xs text-zinc-500">
          This fixes the room, so the new name and type show on past entries too. For a different
          room, add a new one.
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

      <HideButton kind="room" id={opened.id} name={opened.name} />

      <RemoveButton
        what="room"
        confirmText={`Remove ${opened.name}${tableCount > 0 ? ` and its ${tableCount === 1 ? "table" : `${tableCount} tables`}` : ""}? This only works if no batch has ever been in it.`}
        remove={() => {
          const formData = new FormData();
          formData.set("roomId", opened.id);
          formData.set("opened", roomTables(opened.tables.map((t) => t.id)));
          return removeRoom(formData);
        }}
      />
    </div>
  );
}

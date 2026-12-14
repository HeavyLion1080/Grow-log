"use client";

import { useActionState } from "react";
import { ROOM_TYPES } from "@/db/room-types";
import { createRoom, type CreateRoomState } from "./actions";

const initialState: CreateRoomState = {};

export function RoomForm() {
  const [state, action, pending] = useActionState(createRoom, initialState);

  return (
    <form action={action} className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Room name</span>
        <input
          name="name"
          required
          placeholder="Flower room 1"
          className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Type</span>
        <select
          name="type"
          required
          defaultValue="veg"
          className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
        >
          {ROOM_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Quadrants</span>
        <input
          name="quadrants"
          placeholder="A1, A2, B1, B2"
          className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <span className="text-xs text-zinc-500">Comma-separated labels.</span>
      </label>

      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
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

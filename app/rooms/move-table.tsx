"use client";

import { startTransition, useState } from "react";
import { useSave, useSaveAction } from "@/app/save-form";
import { moveTable, type MoveTableState, undoTableMove } from "../batches/actions";
import type { PollenAhead } from "../batches/pollen";
import { PollenAheadNote } from "../batches/pollen-ahead";
import { TestDatabaseNote } from "../batches/test-database";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { tableValues } from "./room-values";
import { inputClass } from "./table-fields";
import type { SavedZone } from "./zone-labels";

/** `pollen` is what the table's batches would be put together with there (T298). */
export type OtherRoom = { id: string; name: string; type: string; pollen?: PollenAhead };
type Table = { id: string; name: string; zones: SavedZone[] };
type Props = {
  table: Table;
  /** The other tables in the same room, which can move along (T267). */
  others: Table[];
  /** The rooms it can go to. */
  rooms: OtherRoom[];
};

const initialState: MoveTableState = {};

/** Puts a table in another room (T66): it was carried there on a day, or was added to the wrong room. */
export function MoveTable(props: Props) {
  const [isOpen, setIsOpen] = useState(false);
  if (props.rooms.length === 0) return null;
  if (isOpen) return <MoveTableForm {...props} onClose={() => setIsOpen(false)} />;
  return (
    <button type="button" onClick={() => setIsOpen(true)} className="self-start rounded border border-zinc-300 px-4 py-2 text-sm dark:border-zinc-700">
      Move to another room
    </button>
  );
}

function MoveTableForm({ table, others, rooms, onClose }: Props & { onClose: () => void }) {
  const today = useToday();
  const [roomId, setRoomId] = useState("");
  const [how, setHow] = useState("");
  // An error or warning is only about the form as it was then.
  const [isResultOld, setIsResultOld] = useState(false);
  const [latest, save, pending] = useSaveAction(async (_prev: MoveTableState, formData: FormData) => {
    const result = await moveTable(formData);
    if (result.ok) onClose();
    return result;
  }, initialState);
  const state = isResultOld ? initialState : latest;
  const room = rooms.find((r) => r.id === roomId);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("tableId", table.id);
        formData.set("opened", tableValues(table));
        for (const id of formData.getAll("also").map(String)) formData.set(`opened-${id}`, tableValues(others.find((t) => t.id === id)!));
        formData.set("timeZone", deviceTimeZone());
        // Sends back the warning that was on screen, so a different one still gets shown.
        formData.set("acceptedWarning", state.warning ?? "");
        setIsResultOld(false);
        startTransition(() => save(formData));
      }}
      onChange={() => setIsResultOld(true)}
      className="flex flex-col gap-3 rounded border border-zinc-200 p-3 dark:border-zinc-800"
    >
      <fieldset disabled={pending} className="flex min-w-0 flex-col gap-3">
        <legend className="mb-2 font-medium">Move {table.name} to another room</legend>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Room</span>
          <select name="roomId" required value={roomId} onChange={(e) => setRoomId(e.target.value)} className={inputClass}>
            <option value="">Pick a room</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <div role="status" className="empty:hidden">
          <PollenAheadNote found={room?.pollen} />
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">What happened?</legend>
          <label className="flex items-start gap-3 rounded border border-zinc-300 px-3 py-3 dark:border-zinc-700">
            <input type="radio" name="how" value="moved" required checked={how === "moved"} onChange={() => setHow("moved")} />
            <span>
              It was moved there with its plants
              <span className="block text-sm text-zinc-600 dark:text-zinc-400">
                Every batch on it gets a move on that day, to the same zone.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-3 rounded border border-zinc-300 px-3 py-3 dark:border-zinc-700">
            <input type="radio" name="how" value="wrong" required checked={how === "wrong"} onChange={() => setHow("wrong")} />
            <span>
              It was always there, I picked the wrong room
              <span className="block text-sm text-zinc-600 dark:text-zinc-400">
                Changes the room on past entries too.
              </span>
            </span>
          </label>
        </fieldset>
        {how === "moved" && (
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Date moved</span>
            <input key={today} type="date" name="date" required defaultValue={today} max={today} className={`${inputClass} self-start`} />
          </label>
        )}
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Name in that room</span>
          <input name="tableName" required defaultValue={table.name} className={inputClass} />
        </label>
        {how === "moved" && others.length > 0 && (
          <fieldset className="flex flex-col">
            <legend className="text-sm font-medium">Also move, the same day</legend>
            {others.map((t) => (
              <label key={t.id} className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" name="also" value={t.id} />
                <span className="wrap-anywhere">{t.name}</span>
              </label>
            ))}
            <p className="text-sm text-zinc-600 dark:text-zinc-400">These keep their names. If one can&apos;t move, none do.</p>
          </fieldset>
        )}
        {how === "moved" && room?.type === "flower" && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            This doesn&apos;t log a flip. If the lights changed too, log that on the batches or their run.
          </p>
        )}
      </fieldset>
      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      {state.warning && !pending && <p className="text-sm whitespace-pre-line text-amber-700 dark:text-amber-500">{state.warning}</p>}
      <TestDatabaseNote />
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900">
          {pending ? "Moving…" : state.warning ? "Yes, move it" : "Move table"}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Takes back a table's move to this room (T266), as if it never moved. Says first what happens. */
export function UndoTableMove({ tableId, from }: { tableId: string; from: string }) {
  const [warning, setWarning] = useState<string>();
  const { error, pending, submit } = useSave(async (formData: FormData) => {
    const result = await undoTableMove(formData);
    setWarning(result.warning);
    return result;
  }, () => {});
  const ask = () => {
    const formData = new FormData();
    formData.set("tableId", tableId);
    formData.set("timeZone", deviceTimeZone());
    formData.set("acceptedWarning", warning ?? "");
    submit(formData);
  };
  return (
    <div className="flex flex-col gap-2 text-sm">
      <button type="button" onClick={ask} disabled={pending} className="self-start rounded border border-zinc-300 px-4 py-2 disabled:opacity-50 dark:border-zinc-700">
        {pending ? "Checking…" : warning ? "Yes, take the move back" : `Take back the move from ${from}`}
      </button>
      {warning && !pending && <p className="text-amber-700 dark:text-amber-500">{warning}</p>}
      {warning && !pending && (
        <button type="button" onClick={() => setWarning(undefined)} className="self-start px-4 py-2">
          Cancel
        </button>
      )}
      {error && !pending && <p className="text-red-600">{error}</p>}
    </div>
  );
}

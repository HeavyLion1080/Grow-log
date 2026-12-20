"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { ROOM_TYPES } from "@/db/room-types";
import { createRoom, type RoomState } from "./actions";
import { duplicateNames, MAX_NEW_TABLES, steppedName } from "./new-tables";
import { inputClass, TableFields } from "./table-fields";

type SavedState = RoomState & { tableCount?: number };
const initialState: SavedState = {};

// The key only has to stay the same while the block is on the page, so typed values don't move on Remove.
type TableBlock = { key: number; startName: string; startGrid?: { rows: string; columns: string } };
const firstTable: TableBlock = { key: 0, startName: "Table 1" };

/** Adds a room with one or more tables, all saved together. */
export function RoomForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const lastKey = useRef(0);
  // Goes up after every saved room, to start over with an empty form.
  const [savedCount, setSavedCount] = useState(0);
  const [tables, setTables] = useState<TableBlock[]>([firstTable]);
  // The table names as typed, in page order, to flag two tables with the same name.
  const [names, setNames] = useState<string[]>([]);

  const [state, save, pending] = useActionState(async (_prev: SavedState, formData: FormData): Promise<SavedState> => {
    const result = await createRoom(formData);
    if (!result.ok) return result;
    setSavedCount((n) => n + 1);
    setTables([firstTable]);
    setNames([]);
    return { ...result, tableCount: formData.getAll("tableName").length };
  }, initialState);

  const typed = () => (formRef.current ? new FormData(formRef.current) : new FormData());
  const readNames = () => setNames(typed().getAll("tableName").map(String));

  function addTable() {
    const form = typed();
    const typedNames = form.getAll("tableName").map(String);
    const rows = form.getAll("rows").map(String);
    const columns = form.getAll("columns").map(String);
    const next: TableBlock = {
      key: ++lastKey.current,
      startName: steppedName(typedNames),
      startGrid: { rows: rows.at(-1) ?? "", columns: columns.at(-1) ?? "" },
    };
    setTables((list) => [...list, next]);
  }

  function removeTable(key: number) {
    setTables((list) => list.filter((t) => t.key !== key));
  }

  // Which table each repeated name was first typed on, e.g. "Table 1 has the same name."
  const sameAs = new Map<number, number>();
  for (const { positions } of duplicateNames(names)) {
    for (const p of positions.slice(1)) sameAs.set(p, positions[0]);
  }

  return (
    <form
      key={savedCount}
      ref={formRef}
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => save(formData));
      }}
      onInput={readNames}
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

      {tables.map((table, i) => (
        <fieldset
          key={table.key}
          className={`flex flex-col gap-4 ${i > 0 ? "border-t border-zinc-200 pt-4 dark:border-zinc-800" : ""}`}
        >
          <legend className="mb-2 font-medium">
            {tables.length === 1 ? "First table" : `Table ${i + 1}`}
          </legend>
          <TableFields
            startName={table.startName}
            startGrid={table.startGrid}
            nameError={
              sameAs.has(i) ? `Table ${sameAs.get(i)! + 1} has the same name.` : undefined
            }
          />
          {i > 0 && (
            <button
              type="button"
              onClick={() => {
                removeTable(table.key);
                // The names change once the table is gone from the page.
                setTimeout(readNames);
              }}
              disabled={pending}
              className="self-start rounded border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700"
            >
              Remove table {i + 1}
            </button>
          )}
        </fieldset>
      ))}

      {tables.length < MAX_NEW_TABLES ? (
        <button
          type="button"
          onClick={() => {
            addTable();
            setTimeout(readNames);
          }}
          disabled={pending}
          className="self-start rounded border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700"
        >
          + Add another table
        </button>
      ) : (
        <p className="text-sm text-zinc-500">
          That&apos;s {MAX_NEW_TABLES} tables. Add more later with &quot;Add table&quot; on the
          room.
        </p>
      )}

      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && !pending && (
        <p className="text-sm text-green-700">
          {state.tableCount && state.tableCount > 1
            ? `Room added with ${state.tableCount} tables.`
            : "Room added."}
        </p>
      )}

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

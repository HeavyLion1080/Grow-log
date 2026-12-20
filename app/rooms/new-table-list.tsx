"use client";

import { useEffect, useRef, useState } from "react";
import { duplicateNames, MAX_NEW_TABLES, steppedName, tableNameKey } from "./new-tables";
import { TableFields } from "./table-fields";

// The key only has to stay the same while the block is on the page, so typed values don't move on Remove.
type TableBlock = { key: number; startName: string; startGrid?: { rows: string; columns: string } };

type Props = {
  /** The first new table's name and grid. */
  startName: string;
  startGrid?: { rows: string; columns: string };
  /** The names of the tables the room already has: none for a new room. */
  roomTables?: string[];
  /** What a block is called: "First table" alone, "Table 2" with others. */
  legend: { alone: string; numbered: string };
  pending: boolean;
  /** Told how many tables are on the form, e.g. for the button's "Add 3 tables". */
  onCountChange?: (count: number) => void;
};

/**
 * The new tables of the Add room and Add table forms: a name, rows and columns for each, with
 * "+ Add another table" and Remove. Must be inside a form, which sends them as repeated
 * `tableName`, `rows` and `columns` fields (read with readTables).
 */
export function NewTableList({
  startName,
  startGrid,
  roomTables = [],
  legend,
  pending,
  onCountChange,
}: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const lastKey = useRef(0);
  const [tables, setTables] = useState<TableBlock[]>([{ key: 0, startName, startGrid }]);
  // The table names as typed, in page order, to flag names that are used twice.
  const [names, setNames] = useState<string[]>([]);

  useEffect(() => onCountChange?.(tables.length), [tables.length, onCountChange]);

  const typed = () => {
    const form = boxRef.current?.closest("form");
    return form ? new FormData(form) : new FormData();
  };
  const readNames = () => setNames(typed().getAll("tableName").map(String));

  function addTable() {
    const form = typed();
    const typedNames = form.getAll("tableName").map(String);
    const rows = form.getAll("rows").map(String);
    const columns = form.getAll("columns").map(String);
    const next: TableBlock = {
      key: ++lastKey.current,
      startName: steppedName([...roomTables, ...typedNames]),
      startGrid: { rows: rows.at(-1) ?? "", columns: columns.at(-1) ?? "" },
    };
    setTables((list) => [...list, next]);
  }

  // Which table each repeated name was first typed on, e.g. "Table 1 has the same name."
  const sameAs = new Map<number, number>();
  for (const { positions } of duplicateNames(names)) {
    for (const p of positions.slice(1)) sameAs.set(p, positions[0]);
  }
  const taken = new Set(roomTables.map(tableNameKey));

  function nameError(i: number): string | undefined {
    const name = names[i];
    if (name !== undefined && taken.has(tableNameKey(name))) {
      return "This room already has a table with this name.";
    }
    const first = sameAs.get(i);
    return first === undefined ? undefined : `${legend.numbered} ${first + 1} has the same name.`;
  }

  return (
    <div ref={boxRef} onInput={readNames} className="flex flex-col gap-4">
      {tables.map((table, i) => (
        <fieldset
          key={table.key}
          className={`flex flex-col gap-4 ${i > 0 ? "border-t border-zinc-200 pt-4 dark:border-zinc-800" : ""}`}
        >
          <legend className="mb-2 font-medium">
            {tables.length === 1 ? legend.alone : `${legend.numbered} ${i + 1}`}
          </legend>
          <TableFields
            startName={table.startName}
            startGrid={table.startGrid}
            nameError={nameError(i)}
          />
          {i > 0 && (
            <button
              type="button"
              onClick={() => {
                setTables((list) => list.filter((t) => t.key !== table.key));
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
          That&apos;s {MAX_NEW_TABLES} tables, the most one save takes. Add more after saving.
        </p>
      )}
    </div>
  );
}

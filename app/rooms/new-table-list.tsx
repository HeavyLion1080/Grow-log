"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  copiedGrid,
  duplicateNames,
  MAX_NEW_TABLES,
  newTablesSummary,
  readTableCount,
  steppedNames,
  tableNameKey,
} from "./new-tables";
import { inputClass, TableFields } from "./table-fields";

// The key only has to stay the same while the block is on the page, so typed values don't move on Remove.
type TableBlock = {
  key: number;
  startName: string;
  startGrid?: { rows: string; columns: string };
};
type Typed = { names: string[]; rows: string[]; columns: string[] };

type Props = {
  /** The rows and columns of the room's last table, for the first new one. Empty ones start at 2 by 2. */
  startGrid?: { rows: string; columns: string };
  /** The names of the tables the room already has, oldest first: none for a new room. */
  roomTables?: string[];
  /** The label of the "How many tables?" box. */
  countLabel: string;
  /** What a block is called: "First table" alone, "Table 2" with others. */
  legend: { alone: string; numbered: string };
  pending: boolean;
  /** Told how many tables are on the form, e.g. for the button's "Add 3 tables". */
  onCountChange?: (count: number) => void;
};

/**
 * The new tables of the Add room and Add table forms. The grower types how many, and that many
 * tables fill in, named on from the room's last table and with its rows and columns (T94). Each
 * has a name, rows and columns, with "+ Add another table" and Remove. Must be inside a form,
 * which sends them as repeated `tableName`, `rows` and `columns` fields (read with readTables).
 */
export function NewTableList({
  startGrid,
  roomTables = [],
  countLabel,
  legend,
  pending,
  onCountChange,
}: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const lastKey = useRef(0);
  const countId = useId();
  const [tables, setTables] = useState<TableBlock[]>([]);
  // The box as typed. It isn't part of the form (form=""), so Save never checks or sends it.
  const [countText, setCountText] = useState("");
  const [countMessage, setCountMessage] = useState<{
    note?: string;
    error?: string;
  }>({});
  // The tables as typed, in page order, to flag names used twice and sum up what Save adds.
  const [typed, setTyped] = useState<Typed>({
    names: [],
    rows: [],
    columns: [],
  });

  useEffect(() => onCountChange?.(tables.length), [tables.length, onCountChange]);

  function readForm(): Typed {
    const form = boxRef.current?.closest("form");
    const data = form ? new FormData(form) : new FormData();
    return {
      names: data.getAll("tableName").map(String),
      rows: data.getAll("rows").map(String),
      columns: data.getAll("columns").map(String),
    };
  }
  // Adding and removing tables fires no input event, so read the form again once they're on the page.
  const readSoon = () => setTimeout(() => setTyped(readForm()));

  /** Makes the list `count` tables long: new ones at the bottom, or the bottom ones taken off. */
  function resize(count: number) {
    readSoon();
    if (count <= tables.length) {
      setTables(tables.slice(0, count));
      return;
    }
    const now = readForm();
    const names = steppedNames([...roomTables, ...now.names], count - tables.length);
    const grid =
      tables.length === 0 ? startGrid : copiedGrid(now.rows.at(-1), now.columns.at(-1), startGrid);
    setTables([
      ...tables,
      ...names.map((name) => ({
        key: ++lastKey.current,
        startName: name,
        startGrid: grid,
      })),
    ]);
  }

  // Only on "Show tables" or Enter, so a number half typed ("1" on the way to "10") never takes
  // tables off. Empty or wrong changes nothing.
  function applyCount() {
    const { count, note, error } = readTableCount(countText);
    setCountMessage({ note, error });
    if (!count) return;
    setCountText(String(count));
    if (count < tables.length && !note) {
      const from = count + 1;
      const cut = from === tables.length ? `table ${from}` : `tables ${from} to ${tables.length}`;
      setCountMessage({ note: `Took off ${cut}.` });
    }
    if (count !== tables.length) resize(count);
  }

  // Save with a number typed but not shown yet fills in the tables instead of saving, so the
  // grower sees them first. Listens on the form itself, which runs before the form's own onSubmit.
  const latest = useRef({ unshown: false, applyCount });
  useEffect(() => {
    const text = countText.trim();
    latest.current = {
      unshown: text !== "" && text !== String(tables.length),
      applyCount,
    };
  });
  useEffect(() => {
    const form = boxRef.current?.closest("form");
    if (!form) return;
    const onSubmit = (e: SubmitEvent) => {
      if (!latest.current.unshown) return;
      e.preventDefault();
      e.stopPropagation();
      latest.current.applyCount();
    };
    form.addEventListener("submit", onSubmit);
    return () => form.removeEventListener("submit", onSubmit);
  }, []);

  function addOne() {
    resize(tables.length + 1);
    setCountText(String(tables.length + 1));
    setCountMessage({});
  }

  function remove(key: number) {
    setTables(tables.filter((t) => t.key !== key));
    readSoon();
    setCountText(String(tables.length - 1));
    setCountMessage({});
  }

  // Which table each repeated name was first typed on, e.g. "Table 1 has the same name."
  const sameAs = new Map<number, number>();
  for (const { positions } of duplicateNames(typed.names)) {
    for (const p of positions.slice(1)) sameAs.set(p, positions[0]);
  }
  const taken = new Set(roomTables.map(tableNameKey));

  function nameError(i: number): string | undefined {
    const name = typed.names[i];
    if (name !== undefined && taken.has(tableNameKey(name))) {
      return "This room already has a table with this name.";
    }
    const first = sameAs.get(i);
    return first === undefined ? undefined : `${legend.numbered} ${first + 1} has the same name.`;
  }

  // Left out while a name is used twice or already taken, since that table says so itself.
  const namesOk = typed.names.every((_, i) => nameError(i) === undefined);
  const summary = namesOk ? newTablesSummary(typed.names, typed.rows, typed.columns) : undefined;

  return (
    <div ref={boxRef} onInput={() => setTyped(readForm())} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label htmlFor={countId} className="text-sm font-medium">
          {countLabel}
        </label>
        <div className="flex gap-2">
          <input
            id={countId}
            form=""
            type="text"
            inputMode="numeric"
            value={countText}
            onChange={(e) => setCountText(e.target.value)}
            // Enter fills in the tables, like the button. It doesn't save the form.
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              applyCount();
            }}
            disabled={pending}
            className={`${inputClass} w-24`}
          />
          <button
            type="button"
            onClick={applyCount}
            disabled={pending}
            className="rounded border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700"
          >
            Show tables
          </button>
        </div>
        {countMessage.error && <span className="text-sm text-red-600">{countMessage.error}</span>}
        {countMessage.note && (
          <span className="text-sm text-amber-700 dark:text-amber-500">{countMessage.note}</span>
        )}
      </div>

      {tables.map((table, i) => (
        <fieldset
          key={table.key}
          className="flex flex-col gap-4 border-t border-zinc-200 pt-4 dark:border-zinc-800"
        >
          <legend className="mb-2 font-medium">
            {tables.length === 1 ? legend.alone : `${legend.numbered} ${i + 1}`}
          </legend>
          <TableFields
            startName={table.startName}
            startGrid={table.startGrid}
            nameError={nameError(i)}
          />
          {tables.length > 1 && (
            <button
              type="button"
              onClick={() => remove(table.key)}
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
          onClick={addOne}
          disabled={pending}
          className="self-start rounded border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700"
        >
          {tables.length === 0 ? "+ Add a table" : "+ Add another table"}
        </button>
      ) : (
        <p className="text-sm text-zinc-500">
          That&apos;s {MAX_NEW_TABLES} tables, the most one save takes. Add more after saving.
        </p>
      )}

      {summary && <p className="text-sm font-medium">{summary}</p>}
    </div>
  );
}

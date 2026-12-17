"use client";

import { useState } from "react";
import {
  addedLabels,
  type Grid,
  MAX_ROWS,
  MAX_ZONES,
  readBiggerGrid,
  readGrid,
  zoneLabels,
} from "./zone-labels";

export const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

type Props = {
  startName: string;
  /** A table being edited: its rows and columns, which it can't go below. */
  current?: Grid;
};

/** A table's name, rows and columns, with a preview of its zones. New ones are marked on an edit. */
export function TableFields({ startName, current }: Props) {
  const [rows, setRows] = useState(current ? String(current.rows) : "");
  const [columns, setColumns] = useState(current ? String(current.columns) : "");
  const { grid, error } = current ? readBiggerGrid(rows, columns, current) : readGrid(rows, columns);
  const labels = grid && zoneLabels(grid);
  const added = new Set(grid && current ? addedLabels(grid, current) : []);

  return (
    <>
      <TableNameField startName={startName} />

      <div className="flex flex-col gap-1">
        <div className="flex gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Rows</span>
            <input
              name="rows"
              type="number"
              min={current?.rows ?? 1}
              max={MAX_ROWS}
              step={1}
              required
              placeholder="2"
              value={rows}
              onChange={(e) => setRows(e.target.value)}
              className={`${inputClass} w-24`}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Columns</span>
            <input
              name="columns"
              type="number"
              min={current?.columns ?? 1}
              max={MAX_ZONES}
              step={1}
              required
              placeholder="4"
              value={columns}
              onChange={(e) => setColumns(e.target.value)}
              className={`${inputClass} w-24`}
            />
          </label>
        </div>
        <span className="text-xs text-zinc-500">
          {current &&
            "Rows and columns can only go up, since zones are never taken away. New zones go below and to the right. "}
          A 4x8 ft table with 2x2 ft zones is 2 rows and 4 columns. For one zone, use 1 and 1.
        </span>
      </div>

      {rows && columns && error && <p className="text-sm text-red-600">{error}</p>}
      {labels && (
        <div className="flex flex-col gap-2 text-sm">
          {current ? (
            <p>
              {added.size === 0
                ? "No new zones."
                : `${added.size} new ${added.size === 1 ? "zone" : "zones"}, ${labels.flat().length} in all.`}
            </p>
          ) : (
            <p>
              {labels.flat().length} {labels.flat().length === 1 ? "zone" : "zones"}. Pick one
              corner of the table as A1 and label it to match.
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="border-collapse">
              <tbody>
                {labels.map((row) => (
                  <tr key={row[0]}>
                    {row.map((label) => (
                      <td
                        key={label}
                        className={`border border-zinc-300 px-3 py-2 text-center dark:border-zinc-700 ${
                          added.has(label) ? "bg-green-50 font-medium dark:bg-green-950" : ""
                        }`}
                      >
                        {label}
                        {added.has(label) && (
                          <span className="block text-xs text-green-700 dark:text-green-400">
                            new
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

/** A table's name. Also used alone, for a table whose zones can't change. */
export function TableNameField({ startName }: { startName: string }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">Table name</span>
      <input name="tableName" required defaultValue={startName} className={inputClass} />
      <span className="text-xs text-zinc-500">
        Or a shelf, rack, tent or tray, e.g. &quot;Shelf 2&quot;.
      </span>
    </label>
  );
}

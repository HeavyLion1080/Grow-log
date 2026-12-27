"use client";

import { useState } from "react";
import { OwnLabels, type TypedLabels } from "./own-labels";
import { type Grid, MAX_ROWS, MAX_ZONES, readGrid, resizeZones, type SavedZone, zoneLabels } from "./zone-labels";

export const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

type Props = {
  startName: string;
  /** For a saved table: its grid and its zones, hidden ones too, to show what a change adds or removes. */
  saved?: { grid: Grid; zones: SavedZone[] };
  /** For a new table: the rows and columns it starts with, as typed. Empty ones start at 2 by 2. */
  startGrid?: { rows: string; columns: string };
  /** Shown under the name, e.g. when another table in the form has the same one. */
  nameError?: string;
};

/** What a new table starts with when there's no table above it to copy, filled in, not a placeholder. */
const NEW_TABLE_GRID = { rows: "2", columns: "2" };

/** A table's name, rows and columns, with a preview of its zones. */
export function TableFields({ startName, saved, startGrid, nameError }: Props) {
  const [rows, setRows] = useState(
    saved ? String(saved.grid.rows) : startGrid?.rows || NEW_TABLE_GRID.rows,
  );
  const [columns, setColumns] = useState(
    saved ? String(saved.grid.columns) : startGrid?.columns || NEW_TABLE_GRID.columns,
  );
  const [typed, setTyped] = useState<TypedLabels>({});
  const { grid, error } = readGrid(rows, columns);
  const labels = grid && zoneLabels(grid);
  const change = saved && grid ? resizeZones(saved.zones.filter((z) => !z.isHidden).map((z) => z.spot), grid) : undefined;
  const added = new Set(change?.add);
  const savedLabels = new Map(saved?.zones.map((z) => [z.spot, z.label]));
  const shownLabel = (spot: string) => (typed[spot] ?? savedLabels.get(spot))?.trim() || spot;
  // Named like the server does if it refuses, with the spot where that differs.
  const cut = (change?.cut ?? []).map((spot) => {
    const label = savedLabels.get(spot) ?? spot;
    return label === spot ? spot : `${label} (${spot})`;
  });

  return (
    <>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Table name</span>
        <input name="tableName" required defaultValue={startName} className={inputClass} />
        <span className="text-xs text-zinc-500">
          Or a shelf, rack, tent or tray, e.g. &quot;Shelf 2&quot;.
        </span>
        {nameError && <span className="text-sm text-red-600">{nameError}</span>}
      </label>

      <div className="flex flex-col gap-1">
        <div className="flex gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Rows</span>
            <input
              name="rows"
              type="number"
              min={1}
              max={MAX_ROWS}
              step={1}
              required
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
              min={1}
              max={MAX_ZONES}
              step={1}
              required
              value={columns}
              onChange={(e) => setColumns(e.target.value)}
              className={`${inputClass} w-24`}
            />
          </label>
        </div>
        <span className="text-xs text-zinc-500">
          A 4x8 ft table with 2x2 ft zones is 2 rows and 4 columns. For one zone, use 1 and 1.
        </span>
      </div>

      {rows && columns && error && <p className="text-sm text-red-600">{error}</p>}
      {labels && (
        <div className="flex flex-col gap-2 text-sm">
          {saved ? (
            <ZoneChanges add={change?.add ?? []} cut={cut} />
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
                        className={`border border-zinc-300 px-3 py-2 text-center dark:border-zinc-700 ${added.has(label) ? "font-semibold text-green-700" : ""}`}
                      >
                        {shownLabel(label)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {saved && <OwnLabels spots={labels.flat()} zones={saved.zones} typed={typed} onType={setTyped} />}
        </div>
      )}
    </>
  );
}

/** What saving a new grid does to a saved table's zones. */
function ZoneChanges({ add, cut }: { add: string[]; cut: string[] }) {
  if (add.length === 0 && cut.length === 0) return <p>The zones stay the same.</p>;
  return (
    <>
      {add.length > 0 && (
        <p className="text-green-700">
          Adds {add.length} {add.length === 1 ? "zone" : "zones"}, in bold.
        </p>
      )}
      {cut.length > 0 && (
        <p className="text-amber-700 dark:text-amber-500">
          Takes away {cut.join(", ")}. A zone a batch was once in stays in that batch&apos;s history, and
          comes back if you make the table bigger again. This doesn&apos;t save while a batch is in one now.
        </p>
      )}
    </>
  );
}

"use client";

import { startTransition, useActionState, useState } from "react";
import { splitBatch, type SplitInput, type SplitState } from "./actions";
import type { RoomOption } from "./batch-form";
import { MAX_NOTES_LENGTH } from "./limits";
import { deviceTimeZone, useToday } from "./use-today";

const initialState: SplitState = {};
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

type Props = {
  batchId: string;
  label: string;
  /** Plants the batch has left, which the new batches must add up to. */
  plantCount: number;
  /** The zone it's in now, picked for the new batches to begin with. */
  zoneId?: string;
  /** Labels this pheno already uses. */
  takenLabels: string[];
  rooms: RoomOption[];
};

// plantCount is text while typing, so the box can be empty.
type Row = { key: number; label: string; plantCount: string; isMother: boolean; zoneId: string };

/** The next free label, e.g. "Jan clones A", then "Jan clones B". Numbers after Z. */
function nextLabel(label: string, taken: string[]): string {
  const used = new Set(taken.map((t) => t.trim().toLowerCase()));
  for (let i = 0; ; i++) {
    const next = `${label} ${i < 26 ? String.fromCharCode(65 + i) : i + 1}`;
    if (!used.has(next.toLowerCase())) return next;
  }
}

/** A Split button that opens the form. Closing the form clears it. */
export function SplitBatch(props: Props) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="mt-2 rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
      >
        Split
      </button>
    );
  }
  return <SplitForm {...props} onClose={() => setIsOpen(false)} />;
}

function SplitForm({
  batchId,
  label,
  plantCount,
  zoneId = "",
  takenLabels,
  rooms,
  onClose,
}: Props & { onClose: () => void }) {
  const addRow = (rows: Row[]): Row[] => [
    ...rows,
    {
      key: Math.max(0, ...rows.map((r) => r.key)) + 1,
      label: nextLabel(label, [...takenLabels, ...rows.map((r) => r.label)]),
      plantCount: "",
      isMother: false,
      zoneId,
    },
  ];
  const [rows, setRows] = useState<Row[]>(() => addRow(addRow([])));
  const [pickedDate, setPickedDate] = useState<string>();
  const [notes, setNotes] = useState("");
  const today = useToday();

  const [state, save, pending] = useActionState(async (_prev: SplitState, input: SplitInput) => {
    const result = await splitBatch(input);
    if (result.ok) onClose();
    return result;
  }, initialState);

  const change = (key: number, changes: Partial<Row>) =>
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...changes } : r)));
  const total = rows.reduce((sum, r) => sum + Number(r.plantCount), 0);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const input: SplitInput = {
          batchId,
          date: pickedDate ?? today,
          timeZone: deviceTimeZone(),
          notes,
          parts: rows.map((r) => ({
            label: r.label,
            plantCount: Number(r.plantCount),
            isMother: r.isMother,
            zoneId: r.zoneId,
          })),
        };
        startTransition(() => save(input));
      }}
      className="mt-3 flex w-full flex-col gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800"
    >
      {rows.map((row, i) => (
        <fieldset
          key={row.key}
          className="flex flex-col gap-3 rounded border border-zinc-200 p-3 dark:border-zinc-800"
        >
          <legend className="px-1 text-sm font-medium">New batch {i + 1}</legend>

          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Label</span>
            <input
              required
              value={row.label}
              onChange={(e) => change(row.key, { label: e.target.value })}
              className={inputClass}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Plant count</span>
            <input
              type="number"
              min={1}
              max={plantCount - 1}
              step={1}
              required
              value={row.plantCount}
              onChange={(e) => change(row.key, { plantCount: e.target.value })}
              className={`${inputClass} w-28`}
            />
          </label>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={row.isMother}
              onChange={(e) => change(row.key, { isMother: e.target.checked })}
            />
            Mother
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Zone</span>
            <select
              required
              value={row.zoneId}
              onChange={(e) => change(row.key, { zoneId: e.target.value })}
              className={inputClass}
            >
              <option value="">Pick a zone</option>
              {rooms.map((r) => (
                <optgroup key={r.id} label={r.name}>
                  {r.zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>

          {rows.length > 2 && (
            <button
              type="button"
              onClick={() => setRows((all) => all.filter((r) => r.key !== row.key))}
              className="self-start text-sm underline"
            >
              Remove
            </button>
          )}
        </fieldset>
      ))}

      <div className="flex items-center justify-between text-sm">
        {/* Every new batch needs a plant, so there can't be more batches than plants. */}
        <button
          type="button"
          disabled={rows.length >= plantCount}
          onClick={() => setRows(addRow)}
          className="underline disabled:opacity-50"
        >
          Add another batch
        </button>
        <span className={total > plantCount ? "text-red-600" : undefined}>
          {total} of {plantCount} plants
        </span>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Date split</span>
        <input
          type="date"
          required
          max={today || undefined}
          value={pickedDate ?? today}
          onChange={(e) => setPickedDate(e.target.value)}
          className={`${inputClass} self-start`}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Notes (optional)</span>
        <textarea
          rows={2}
          maxLength={MAX_NOTES_LENGTH}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className={inputClass}
        />
      </label>

      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending || total !== plantCount}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Splitting…" : "Split batch"}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}

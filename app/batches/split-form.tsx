"use client";

import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import type { WeighedAs } from "@/db/weighed-as";
import { useDefaultWeighedAs } from "./weighed-as-default";
import { splitBatch, type SplitInput, type SplitState } from "./actions";
import { plantCountLabel } from "./batch-count";
import type { RoomOption } from "./batch-form";
import { pickable, zonePlaces } from "./zone-search";
import type { Stage } from "./batch-status";
import { SprayWarning } from "../programs/spray-views";
import { splitAsksForHarvest } from "./harvest";
import { MAX_NOTES_LENGTH } from "./limits";
import { splitPollenAhead } from "./pollen";
import { PollenAheadNote } from "./pollen-ahead";
import { TestDatabaseNote } from "./test-database";
import { deviceTimeZone, useToday } from "./use-today";
import { OuncesHint, WeighedAsSelect } from "./weight-input";
import { ZonePick } from "./zone-pick";
import type { MovingBatch } from "./zone-use";
import { useZoneUse } from "./zone-use-provider";

const initialState: SplitState = {};
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

type Props = {
  batchId: string;
  /** Its name and `pollenMarks`, to say what a male would be put next to (T296). */
  batch: Omit<MovingBatch, "id">;
  label: string;
  /** Plants the batch has left, which the new batches must add up to. */
  plantCount: number;
  /** Its stage now. In flower, a new batch going into a drying room asks about its harvest (T153). */
  stage?: Stage;
  /** The zone it's in now, picked for the new batches to begin with. */
  zoneId?: string;
  /** Labels this pheno already uses. */
  takenLabels: string[];
  rooms: RoomOption[];
};

// plantCount is text while typing, so the box can be empty.
type Row = {
  key: number;
  label: string;
  plantCount: string;
  isMother: boolean;
  zoneId: string;
  /** The answer to "Harvest this batch?", for the zone that's picked. */
  harvest?: boolean;
  weight: string;
  /** Only once picked: until then it follows the grower's default (T80). */
  weighedAs?: WeighedAs;
};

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
        className="mt-2 min-h-12 rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
      >
        Split
      </button>
    );
  }
  return <SplitForm {...props} onClose={() => setIsOpen(false)} />;
}

function SplitForm({
  batchId,
  batch,
  label,
  plantCount,
  stage,
  zoneId: zoneNow = "",
  takenLabels,
  rooms,
  onClose,
}: Props & { onClose: () => void }) {
  const usual = useDefaultWeighedAs();
  const use = useZoneUse() ?? {};
  // Not from a hidden zone (T65): the picker can't show it, so the grower picks one.
  const zoneId = zonePlaces(pickable(rooms)).some((z) => z.id === zoneNow) ? zoneNow : "";
  /** The zones the other new batches go to. Not the one it's in: they all start there. */
  const pickedByOthers = (row: Row) => {
    const others = rows.filter((r) => r.key !== row.key && r.zoneId && r.zoneId !== zoneNow);
    const names = Map.groupBy(others, (r) => r.zoneId);
    return Object.fromEntries([...names].map(([id, picked]) => [id, picked.map((r) => r.label.trim() || "another new batch")]));
  };
  const addRow = (rows: Row[]): Row[] => [
    ...rows,
    {
      key: Math.max(0, ...rows.map((r) => r.key)) + 1,
      label: nextLabel(label, [...takenLabels, ...rows.map((r) => r.label)]),
      plantCount: "",
      isMother: false,
      zoneId,
      weight: "",
    },
  ];
  const [rows, setRows] = useState<Row[]>(() => addRow(addRow([])));
  const [pickedDate, setPickedDate] = useState<string>();
  const [notes, setNotes] = useState("");
  const today = useToday();

  const [state, save, pending] = useSaveAction(async (_prev: SplitState, input: SplitInput) => {
    const result = await splitBatch(input);
    if (result.ok) onClose();
    return result;
  }, initialState);

  const change = (key: number, changes: Partial<Row>) =>
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...changes } : r)));
  // Worked out from what the page shows now, so an answer is only sent while its question is there.
  const asksForHarvest = (row: Row) =>
    splitAsksForHarvest(
      stage,
      rooms.find((r) => r.tables.some((t) => t.zones.some((z) => z.id === row.zoneId)))?.type,
    );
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
            ...(asksForHarvest(r) && { harvest: r.harvest }),
            ...(asksForHarvest(r) && r.harvest && { weight: r.weight, weighedAs: r.weighedAs ?? usual }),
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

          <ZonePick
            label="Zone"
            rooms={rooms}
            value={row.zoneId}
            hereBatchId={batchId}
            alsoPicked={pickedByOthers(row)}
            // Another zone is another question, so the answer starts over.
            onPick={(picked) =>
              change(row.key, { zoneId: picked, harvest: undefined, weight: "" })
            }
          />

          <div role="status" className="empty:-mt-3">
            <PollenAheadNote found={splitPollenAhead(use, rooms, row.zoneId, { ...batch, id: batchId }, rows.filter((r) => r.key !== row.key).map((r) => r.zoneId))} />
          </div>

          {asksForHarvest(row) && (
            <fieldset className="flex flex-col gap-2 text-sm">
              <legend className="mb-1 text-amber-700 dark:text-amber-500">
                This is where cut plants go. Harvest this whole new batch
                {Number(row.plantCount) > 0 && ` (${plantCountLabel(Number(row.plantCount))})`}?
              </legend>
              {([true, false] as const).map((answer) => (
                <label key={String(answer)} className="flex min-h-11 items-center gap-2">
                  <input
                    type="radio"
                    name={`harvest-${row.key}`}
                    required
                    checked={row.harvest === answer}
                    onChange={() => change(row.key, { harvest: answer })}
                  />
                  {answer ? "Yes, harvest it" : "No, still in flower"}
                </label>
              ))}
              {row.harvest && <SprayWarning batchIds={[batchId]} />}
              {row.harvest && (
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="font-medium">Wet weight (g, optional)</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={row.weight}
                        onChange={(e) => change(row.key, { weight: e.target.value })}
                        className={`${inputClass} w-32`}
                      />
                    </label>
                    <WeighedAsSelect
                      value={row.weighedAs ?? usual}
                      onChange={(weighedAs) => change(row.key, { weighedAs })}
                    />
                  </div>
                  <OuncesHint typed={row.weight} />
                  <p>
                    The harvest gets the split&apos;s date. You can add the weight later under Weights
                    on Home, but it loses water from the day it&apos;s cut.
                  </p>
                </div>
              )}
            </fieldset>
          )}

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

      <TestDatabaseNote />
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

"use client";

import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { flipBatches, type FlipBatchesState } from "../batches/actions";
import { BatchChecklist, BatchRow, MotherNote, tickedWith } from "../batches/batch-checklist";
import { batchAndPlantCount, batchCount, plantTotal } from "../batches/batch-count";
import type { RoomOption } from "../batches/batch-form";
import { FormBar, KeepInView } from "../batches/form-bar";
import { MAX_NOTES_LENGTH } from "../batches/limits";
import { TestDatabaseNote } from "../batches/test-database";
import { deviceTimeZone, useToday } from "../batches/use-today";
import type { PickBatch } from "./run-batches-form";
import { flipsAtFirst } from "./run-checks";

const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/** Flips the ticked batches of a run on one day, all or nothing. */
export function FlipForm({
  runId,
  batches,
  autoflowers,
  sameRooms,
  rooms,
  onClose,
}: {
  runId: string;
  /** Those that can be flipped (flipCheck). */
  batches: PickBatch[];
  /** How many autoflowers in the run aren't in flower yet. They're never flipped. */
  autoflowers: number;
  /**
   * The rooms of `batchIds`, with what's in veg there but not in this run, mothers apart, since the
   * lights change for them too.
   */
  sameRooms: { room: string; count: number; mothers: number; batchIds: string[] }[];
  rooms: RoomOption[];
  onClose: (saved?: string) => void;
}) {
  // Only what was listed when the form opened. One added to the run later starts unticked, so it's
  // never flipped unseen.
  const [tickedIds, setTickedIds] = useState<ReadonlySet<string>>(
    () => new Set(batches.filter((b) => flipsAtFirst({ ...b, isAutoflower: false })).map((b) => b.id)),
  );
  const [pickedDate, setPickedDate] = useState<string>();
  const today = useToday();
  const listed = batches.filter((b) => tickedIds.has(b.id));
  const ticked = new Set(listed.map((b) => b.id));
  const roomsHere = sameRooms
    .filter((r) => r.batchIds.some((id) => ticked.has(id)))
    .map((r) => {
      const staying = batches.filter((b) => b.isMother && !ticked.has(b.id) && r.batchIds.includes(b.id));
      return { ...r, mothers: r.mothers + staying.length };
    })
    .filter((r) => r.count > 0 || r.mothers > 0);

  const [state, save, pending] = useSaveAction(async (_prev: FlipBatchesState, formData: FormData) => {
    const left = batches.length - ticked.size;
    const result = await flipBatches(formData);
    if (result.saved) {
      const { flipped, plants, alreadyFlipped, noPlants } = result.saved;
      onClose(
        [
          `Flipped ${batchAndPlantCount(flipped, plants)}.`,
          alreadyFlipped > 0 && `${batchCount(alreadyFlipped)} ${alreadyFlipped === 1 ? "was" : "were"} in flower already.`,
          noPlants > 0 && `${batchCount(noPlants)} had no plants left.`,
          left > 0 && `${batchCount(left)} in this run ${left === 1 ? "isn't" : "aren't"} flipped yet.`,
          "If they go to another room, use Move several on the Batches page.",
          // Asked, never done by itself: the lights may be another room's, or changed on another day (T16).
          "If a room's lights changed, log it on that room's page.",
        ]
          .filter(Boolean)
          .join(" "),
      );
    }
    return result;
  }, {});
  // A warning is only about what was picked then.
  const [changedSince, setChangedSince] = useState(false);
  const warning = changedSince ? undefined : state.warning;

  return (
    <KeepInView>
      <form
        // Not action={save}: React clears the form after an action, even a failed one.
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          formData.set("runId", runId);
          formData.set("timeZone", deviceTimeZone());
          formData.set("acceptedWarning", warning ?? "");
          setChangedSince(false);
          startTransition(() => save(formData));
        }}
        onChange={() => setChangedSince(true)}
        className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
      >
        <p className="font-medium">Flip this run to 12/12</p>
        <fieldset disabled={pending} className="contents">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Date flipped</span>
            <input
              name="date"
              type="date"
              required
              max={today || undefined}
              value={pickedDate ?? today}
              onChange={(e) => setPickedDate(e.target.value)}
              className={`${inputClass} self-start`}
            />
            <span className="text-xs text-zinc-500">That day is flower day 1.</span>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Notes (optional)</span>
            <textarea name="notes" rows={2} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
            <span className="text-xs text-zinc-500">Saved on every batch you flip.</span>
          </label>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Batches in veg are ticked. Seedlings, clones and mothers aren&apos;t.
            {autoflowers > 0 &&
              ` ${batchCount(autoflowers)} of autoflowers ${autoflowers === 1 ? "isn't" : "aren't"} listed, since they flower by themselves: log Started flowering on ${autoflowers === 1 ? "it" : "them"}.`}
          </p>
          <BatchChecklist
            items={batches.map((b) => ({
              value: b.id,
              zoneId: b.zoneId,
              isMother: b.isMother,
              plantCount: b.plantCount,
              content: <BatchRow batch={b} />,
            }))}
            rooms={rooms}
            name="batchId"
            ticked={ticked}
            onTick={(ids, isTicked) => {
              setChangedSince(true);
              setTickedIds((prev) => tickedWith(prev, ids, isTicked));
            }}
          />
          {roomsHere.map((r) => (
            <p key={r.room} className="text-sm text-amber-700 dark:text-amber-500">
              {r.count > 0 &&
                `${r.room} also has ${batchCount(r.count)} in veg that ${r.count === 1 ? "isn't" : "aren't"} in this run. If the lights change there, ${r.count === 1 ? "it flips" : "they flip"} too. `}
              {r.mothers > 0 &&
                `${r.room} has ${r.mothers} ${r.mothers === 1 ? "mother" : "mothers"} that ${r.mothers === 1 ? "isn't" : "aren't"} being flipped. Keep ${r.mothers === 1 ? "it" : "them"} on veg light.`}
            </p>
          ))}
        </fieldset>
        {warning && !pending && (
          <KeepInView on={warning}>
            <p role="alert" className="text-sm text-amber-700 dark:text-amber-500">
              {warning} Check the ticks, or flip anyway.
            </p>
          </KeepInView>
        )}
        <FormBar
          buttons={
            <>
              <button
                type="submit"
                disabled={pending || ticked.size === 0}
                className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
              >
                {pending
                  ? "Flipping…"
                  : ticked.size === 0
                    ? "Tick some batches"
                    : warning
                      ? "Flip anyway"
                      : `Flip ${batchAndPlantCount(ticked.size, plantTotal(listed))}`}
              </button>
              <button type="button" onClick={() => onClose()} disabled={pending} className="px-4 py-2">
                Cancel
              </button>
            </>
          }
        >
          {state.error && !pending && !changedSince && (
            <p role="alert" className="text-sm text-red-600">
              {state.error}
            </p>
          )}
          <MotherNote mothers={listed.filter((b) => b.isMother)} />
          <TestDatabaseNote />
        </FormBar>
      </form>
    </KeepInView>
  );
}

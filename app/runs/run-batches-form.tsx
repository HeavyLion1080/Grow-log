"use client";

import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { BatchChecklist, BatchRow, MotherNote, tickedWith, type RowBatch } from "../batches/batch-checklist";
import { batchAndPlantCount, batchCount, plantTotal } from "../batches/batch-count";
import type { RoomOption } from "../batches/batch-form";
import { FormBar, KeepInView } from "../batches/form-bar";
import { TestDatabaseNote } from "../batches/test-database";
import { addToRun, takeOutOfRun, type RunBatchesState } from "./actions";

export type PickBatch = RowBatch & { id: string; zoneId?: string };

/** Ticks batches to put in the run, or to take out of it. Nothing starts ticked. */
export function RunBatchesForm({
  runId,
  change,
  batches,
  inOtherRuns = 0,
  rooms,
  onClose,
}: {
  runId: string;
  change: "add" | "takeOut";
  batches: PickBatch[];
  /** Batches that can't be added since they're in another run. */
  inOtherRuns?: number;
  rooms: RoomOption[];
  /** With what was saved, or nothing if it was cancelled. */
  onClose: (saved?: string) => void;
}) {
  const [tickedIds, setTickedIds] = useState<ReadonlySet<string>>(new Set());
  const isAdd = change === "add";
  const listed = batches.filter((b) => tickedIds.has(b.id));
  const ticked = new Set(listed.map((b) => b.id));

  const [state, save, pending] = useSaveAction(async (_prev: RunBatchesState, formData: FormData) => {
    const result = await (isAdd ? addToRun(formData) : takeOutOfRun(formData));
    if (result.changed !== undefined) {
      const count = batchCount(result.changed);
      onClose(
        result.changed === 0
          ? `Nothing changed: ${isAdd ? "they were in the run already" : "they weren't in the run any more"}.`
          : isAdd
            ? `Added ${count}.`
            : `Took out ${count}.`,
      );
    }
    return result;
  }, {});

  return (
    <KeepInView>
      <form
        // Not action={save}: React clears the form after an action, even a failed one.
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          formData.set("runId", runId);
          startTransition(() => save(formData));
        }}
        className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
      >
        <p className="font-medium">{isAdd ? "Add batches to this run" : "Take batches out of this run"}</p>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {isAdd
            ? batches.length > 0
              ? "Pick everything that flowers together. Batches already in flower can go in too."
              : "Every batch that's growing is in a run already, or there are none."
            : "They stay as they are. Only the run changes."}
          {inOtherRuns > 0 &&
            ` ${batchCount(inOtherRuns)} in another run ${inOtherRuns === 1 ? "isn't" : "aren't"} listed: take ${inOtherRuns === 1 ? "it" : "them"} out there first.`}
        </p>
        <fieldset disabled={pending} className="contents">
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
            onTick={(ids, isTicked) => setTickedIds((prev) => tickedWith(prev, ids, isTicked))}
            ticksRooms
          />
        </fieldset>
        <FormBar
          buttons={
            <>
              <button
                type="submit"
                disabled={pending || ticked.size === 0}
                className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
              >
                {pending
                  ? "Saving…"
                  : ticked.size === 0
                    ? "Tick some batches"
                    : `${isAdd ? "Add" : "Take out"} ${batchAndPlantCount(ticked.size, plantTotal(listed))}`}
              </button>
              <button type="button" onClick={() => onClose()} disabled={pending} className="px-4 py-2">
                Cancel
              </button>
            </>
          }
        >
          {state.error && !pending && (
            <p role="alert" className="text-sm text-red-600">
              {state.error}
            </p>
          )}
          {isAdd && <MotherNote mothers={listed.filter((b) => b.isMother)} />}
          <TestDatabaseNote />
        </FormBar>
      </form>
    </KeepInView>
  );
}

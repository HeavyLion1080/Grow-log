"use client";

import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { BatchChecklist, BatchRow, tickedWith, type RowBatch } from "../batches/batch-checklist";
import { batchAndPlantCount, batchCount, plantTotal } from "../batches/batch-count";
import type { RoomOption } from "../batches/batch-form";
import { FormBar, KeepInView } from "../batches/form-bar";
import { TestDatabaseNote } from "../batches/test-database";
import { addToHunt, setControls, takeOutOfHunt, type HuntBatchesState } from "./actions";

export type PickBatch = RowBatch & { id: string; zoneId?: string };
type Change = "add" | "takeOut" | "controls";

const TEXT: Record<Change, { button: string; title: string; help: string; save: string }> = {
  add: {
    button: "Add batches",
    title: "Add batches to this hunt",
    help: "Pick what you're comparing. Any stage can go in, also dried ones, and a batch can be in more than one hunt.",
    save: "Add",
  },
  takeOut: {
    button: "Take out",
    title: "Take batches out of this hunt",
    help: "They stay as they are. Only the hunt changes.",
    save: "Take out",
  },
  controls: {
    button: "Controls",
    title: "Pick the controls",
    help: "A control is a plant you already know, to compare the others against. Tick each one, or none.",
    save: "Save",
  },
};
const SAVES = { add: addToHunt, takeOut: takeOutOfHunt, controls: setControls };

/** A hunt's buttons. One form is open at a time, and what it saved stays on the page. */
export function HuntActions({
  huntId,
  canAdd,
  inHunt,
  controlIds,
  rooms,
}: {
  huntId: string;
  canAdd: PickBatch[];
  inHunt: PickBatch[];
  controlIds: string[];
  rooms: RoomOption[];
}) {
  const [open, setOpen] = useState<Change>();
  const [saved, setSaved] = useState<string>();
  if (open) {
    return (
      <HuntBatchesForm
        key={open}
        huntId={huntId}
        change={open}
        batches={open === "add" ? canAdd : inHunt}
        startsTicked={open === "controls" ? controlIds : []}
        rooms={rooms}
        onClose={(text) => {
          setOpen(undefined);
          setSaved(text);
        }}
      />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {saved && (
        <KeepInView>
          <p role="status" className="text-sm text-green-700">
            {saved}
          </p>
        </KeepInView>
      )}
      <div className="flex flex-wrap gap-2">
        {(inHunt.length > 0 ? (["add", "takeOut", "controls"] as const) : (["add"] as const)).map((change) => (
          <button
            key={change}
            type="button"
            onClick={() => {
              setSaved(undefined);
              setOpen(change);
            }}
            className="min-h-12 rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
          >
            {TEXT[change].button}
          </button>
        ))}
      </div>
    </div>
  );
}

function HuntBatchesForm({
  huntId,
  change,
  batches,
  startsTicked,
  rooms,
  onClose,
}: {
  huntId: string;
  change: Change;
  batches: PickBatch[];
  startsTicked: string[];
  rooms: RoomOption[];
  /** With what was saved, or nothing if it was cancelled. */
  onClose: (saved?: string) => void;
}) {
  const [tickedIds, setTickedIds] = useState<ReadonlySet<string>>(new Set(startsTicked));
  // What was ticked when it asked about a second strain, so other ticks ask again.
  const [askedFor, setAskedFor] = useState("");
  const listed = batches.filter((b) => tickedIds.has(b.id));
  const ticked = new Set(listed.map((b) => b.id));
  const sendsFor = [...ticked].sort().join(" ");
  const text = TEXT[change];

  const [state, save, pending] = useSaveAction(async (_prev: HuntBatchesState, formData: FormData) => {
    const result = await SAVES[change](formData);
    if (result.changed !== undefined) {
      const count = batchCount(result.changed);
      onClose(
        result.changed === 0
          ? "Nothing changed."
          : change === "add"
            ? `Added ${count}.`
            : change === "takeOut"
              ? `Took out ${count}.`
              : "Controls saved.",
      );
    }
    return result;
  }, {});
  const question = askedFor === sendsFor && !pending ? state.question : undefined;

  return (
    <KeepInView>
      <form
        // Not action={save}: React clears the form after an action, even a failed one.
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
          formData.set("huntId", huntId);
          setAskedFor(sendsFor);
          startTransition(() => save(formData));
        }}
        className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
      >
        <p className="font-medium">{text.title}</p>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {batches.length > 0 ? text.help : "Every batch is in this hunt already, or there are none."}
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
            startsOpen={change === "controls"}
            ticksRooms={change !== "controls"}
          />
        </fieldset>
        <FormBar
          buttons={
            <>
              <button
                type="submit"
                disabled={pending || (change !== "controls" && ticked.size === 0)}
                className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
              >
                {pending
                  ? "Saving…"
                  : change === "controls"
                    ? text.save
                    : ticked.size === 0
                      ? "Tick some batches"
                      : `${text.save} ${batchAndPlantCount(ticked.size, plantTotal(listed))}`}
              </button>
              {question && (
                <button
                  type="submit"
                  name="acceptedStrains"
                  value={question}
                  className="rounded border px-3 py-2 text-sm"
                >
                  Add them anyway
                </button>
              )}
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
          {question && (
            <p role="alert" className="text-sm text-amber-700 dark:text-amber-500">
              {question}
            </p>
          )}
          <TestDatabaseNote />
        </FormBar>
      </form>
    </KeepInView>
  );
}

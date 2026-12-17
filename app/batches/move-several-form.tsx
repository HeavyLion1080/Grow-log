"use client";

import { startTransition, useActionState, useState } from "react";
import { zoneName } from "../rooms/zone-names";
import { moveBatches, type MoveBatchesState } from "./actions";
import type { RoomOption } from "./batch-form";
import { BatchNames } from "./batch-names";
import { MoveFields } from "./move-form";
import { formatDay } from "./moved-start-note";
import { deviceTimeZone } from "./use-today";

const initialState: MoveBatchesState = {};

type BatchOption = { id: string; name: string; label: string; zoneId?: string };
type Props = { batches: BatchOption[]; rooms: RoomOption[] };

const count = (n: number) => `${n} ${n === 1 ? "batch" : "batches"}`;

/** A Move several button that opens a checklist of batches. Closing it clears it. */
export function MoveSeveral(props: Props) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
      >
        Move several
      </button>
    );
  }
  return <MoveSeveralForm {...props} onClose={() => setIsOpen(false)} />;
}

/** Names the batches that weren't moved because of their guessed start, with a link to fix each. */
function StartFixNote({ batches = [] }: { batches?: MoveBatchesState["needStartFix"] }) {
  if (batches.length === 0) return null;
  return (
    <p className="text-amber-700 dark:text-amber-500">
      Not moved:{" "}
      <BatchNames batches={batches} />. The start date is only a guess, and it&apos;s later than
      this move. If a batch was already
      in that zone by then, open it and change its sown or cloned date with &quot;Fix a
      mistake&quot;.
    </p>
  );
}

function MoveSeveralForm({ batches, rooms, onClose }: Props & { onClose: () => void }) {
  const [tickedIds, setTickedIds] = useState<ReadonlySet<string>>(new Set());
  const [state, save, pending] = useActionState(
    (_prev: MoveBatchesState, formData: FormData) => moveBatches(formData),
    initialState,
  );

  if (state.saved) {
    const { moved, skipped, withLaterMove, withMovedStart, startMovedTo } = state.saved;
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800">
        <p className="text-green-700">
          Moved {count(moved)}.
          {skipped > 0 && ` ${skipped} ${skipped === 1 ? "was" : "were"} already there.`}
          {withLaterMove > 0 &&
            ` The current zone didn't change for ${withLaterMove} of them because of a later move.`}
        </p>
        <StartFixNote batches={state.needStartFix} />
        {startMovedTo && (
          <p className="text-amber-700 dark:text-amber-500">
            The start date was only a guess for {withMovedStart} of them, so it moved back to{" "}
            {formatDay(startMovedTo)} to fit. It&apos;s still tagged as estimated.
          </p>
        )}
        <button type="button" onClick={onClose} className="self-start underline">
          Close
        </button>
      </div>
    );
  }

  // In the order of the zone list, so A2 comes before A10.
  const groups = rooms
    .flatMap((r) =>
      r.tables.flatMap((t) =>
        t.zones.map((z) => ({
          key: z.id,
          name: zoneName(r.name, t.name, z.label),
          inZone: batches.filter((b) => b.zoneId === z.id),
        })),
      ),
    )
    .concat({ key: "none", name: "No zone yet", inZone: batches.filter((b) => !b.zoneId) })
    .filter((g) => g.inZone.length > 0);
  // Only batches still on the list, in case one left it while this was open.
  const tickedCount = batches.filter((b) => tickedIds.has(b.id)).length;

  function tick(ids: string[], isTicked: boolean) {
    setTickedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (isTicked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("timeZone", deviceTimeZone());
        startTransition(() => save(formData));
      }}
      className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
    >
      <p className="font-medium">Move several batches</p>

      {groups.map(({ key, name, inZone }) => {
        const allTicked = inZone.every((b) => tickedIds.has(b.id));
        return (
          <fieldset key={key} className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">{name}</legend>
            <button
              type="button"
              aria-label={`${allTicked ? "Untick" : "Tick"} all in ${name}`}
              onClick={() => tick(inZone.map((b) => b.id), !allTicked)}
              className="self-start text-sm underline"
            >
              {allTicked ? "Untick all" : "Tick all"} ({inZone.length})
            </button>
            {inZone.map((b) => (
              <label key={b.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="batchId"
                  value={b.id}
                  checked={tickedIds.has(b.id)}
                  onChange={(e) => tick([b.id], e.target.checked)}
                />
                <span>
                  {b.name} <span className="text-zinc-500">{b.label}</span>
                </span>
              </label>
            ))}
          </fieldset>
        );
      })}

      <MoveFields rooms={rooms} />

      {state.error && !pending && (
        <div className="flex flex-col gap-2 text-sm">
          <p className="text-red-600">{state.error}</p>
          <StartFixNote batches={state.needStartFix} />
        </div>
      )}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending || tickedCount === 0}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Moving…" : tickedCount === 0 ? "Tick some batches" : `Move ${count(tickedCount)}`}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}

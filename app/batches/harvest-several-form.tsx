"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { startTransition, useActionState, useState } from "react";
import { harvestBatches, type HarvestBatchesState } from "./actions";
import { BatchChecklist, tickedWith } from "./batch-checklist";
import type { RoomOption } from "./batch-form";
import type { Stage } from "./batch-status";
import { harvestCheck, strainsOf } from "./harvest";
import { MAX_NOTES_LENGTH } from "./limits";
import { StageDay } from "./stage-day";
import { tagClass } from "./tag-class";
import { deviceTimeZone, useToday } from "./use-today";

type BatchOption = {
  id: string;
  label: string;
  strainId: string;
  strainName: string;
  breeder: string;
  phenoNumber: number;
  stage?: Stage;
  stageStartedAt?: Date;
  isStageStartEstimated: boolean;
  isMother: boolean;
  plantCount: number;
  zoneId?: string;
};
type Props = {
  /** Every current batch. Only those in flower are listed. */
  batches: BatchOption[];
  rooms: RoomOption[];
};

/** What was saved, and in which room, since the room leaves the list once it's all harvested. */
type FormState = HarvestBatchesState & { roomId?: string; roomName?: string };

const NO_ZONE = "none";
const count = (n: number) => `${n} ${n === 1 ? "batch" : "batches"}`;
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/**
 * A Harvest several button that logs a harvest on every ticked batch of a room (T91). It stays on
 * the page without its button when nothing is left in flower, so what was saved can still be read.
 */
export function HarvestSeveral({ batches, rooms }: Props) {
  const [isOpen, setIsOpen] = useState(false);

  if (isOpen) {
    return <HarvestSeveralForm batches={batches} rooms={rooms} onClose={() => setIsOpen(false)} />;
  }
  if (batches.filter((b) => harvestCheck(b) === "harvest").length < 2) return null;
  return (
    <button
      type="button"
      onClick={() => setIsOpen(true)}
      className="self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
    >
      Harvest several
    </button>
  );
}

function HarvestSeveralForm({ batches, rooms, onClose }: Props & { onClose: () => void }) {
  const [roomId, setRoomId] = useState("");
  // Every batch in the room when it was picked. One that gets there later, e.g. moved in on another
  // phone, stays unticked, so it's never harvested unseen.
  const [tickedIds, setTickedIds] = useState<ReadonlySet<string>>(new Set());
  const [pickedDate, setPickedDate] = useState<string>();
  const today = useToday();
  const params = useSearchParams();
  const isFiltered = ["search", "strain", "stage", "room"].some((name) => params.get(name));
  const [state, save, pending] = useActionState(
    async (_prev: FormState, formData: FormData): Promise<FormState> => ({
      ...(await harvestBatches(formData)),
      roomId,
      roomName: String(formData.get("roomName") ?? ""),
    }),
    {},
  );

  if (state.saved) return <Saved saved={state.saved} roomName={state.roomName} onClose={onClose} />;

  const roomOf = new Map(
    rooms.flatMap((r) => r.tables.flatMap((t) => t.zones.map((z) => [z.id, r.id] as const))),
  );
  const inRoom = (id: string, check: ReturnType<typeof harvestCheck>) =>
    batches.filter(
      (b) => (roomOf.get(b.zoneId ?? "") ?? NO_ZONE) === id && harvestCheck(b) === check,
    );
  const options = [...rooms, { id: NO_ZONE, name: "No zone yet" }]
    .map(({ id, name }) => ({ id, name, size: inRoom(id, "harvest").length }))
    .filter((r) => r.size > 0);
  const listed = inRoom(roomId, "harvest");
  const emptyCount = inRoom(roomId, "no plants").length;
  const ticked = new Set(listed.map((b) => b.id).filter((id) => tickedIds.has(id)));
  const motherCount = listed.filter((b) => b.isMother && ticked.has(b.id)).length;
  const strains = strainsOf(listed);
  const tick = (ids: string[], isTicked: boolean) =>
    setTickedIds((prev) => tickedWith(prev, ids, isTicked));

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("timeZone", deviceTimeZone());
        if (roomId !== NO_ZONE) {
          formData.set("roomName", options.find((r) => r.id === roomId)?.name ?? "");
        }
        startTransition(() => save(formData));
      }}
      className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
    >
      <p className="font-medium">Harvest several batches</p>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Room</span>
        <select
          required
          value={options.some((r) => r.id === roomId) ? roomId : ""}
          onChange={(e) => {
            setRoomId(e.target.value);
            setTickedIds(new Set(inRoom(e.target.value, "harvest").map((b) => b.id)));
          }}
          disabled={pending}
          className={inputClass}
        >
          <option value="">Pick a room</option>
          {options.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name} ({r.size} in flower)
            </option>
          ))}
        </select>
      </label>

      {listed.length > 0 && (
        // A tick changed while saving wouldn't count.
        <fieldset disabled={pending} className="contents">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Every batch that was in flower here when you picked the room is ticked. Untick the ones you&apos;re not cutting.
            {isFiltered && " Batches hidden by the page's search or filters are listed too."}
            {emptyCount > 0 && ` ${count(emptyCount)} with no plants left ${emptyCount === 1 ? "isn't" : "aren't"} listed.`}
          </p>

          {strains.length > 1 && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">By strain</legend>
              {strains.map((s) => {
                const tickedCount = s.batchIds.filter((id) => ticked.has(id)).length;
                const isAll = tickedCount === s.batchIds.length;
                return (
                  <label key={s.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={isAll}
                      ref={(el) => {
                        if (el) el.indeterminate = tickedCount > 0 && !isAll;
                      }}
                      onChange={() => tick(s.batchIds, !isAll)}
                    />
                    <span>
                      {s.name}{" "}
                      <span className="text-zinc-500">
                        {tickedCount} of {s.batchIds.length} ticked
                      </span>
                    </span>
                  </label>
                );
              })}
            </fieldset>
          )}

          <BatchChecklist
            items={listed.map((b) => ({
              value: b.id,
              zoneId: b.zoneId,
              content: (
                <>
                  {b.strainName} #{b.phenoNumber} <span className="text-zinc-500">{b.label}</span>{" "}
                  <span className="flex flex-wrap items-center gap-x-2 text-zinc-600 dark:text-zinc-400">
                    <StageDay
                      stage={b.stage}
                      startedAt={b.stageStartedAt}
                      isEstimated={b.isStageStartEstimated}
                    />
                    {b.isMother && <span className={tagClass}>Mother</span>}
                  </span>
                </>
              ),
            }))}
            rooms={rooms}
            name="batchId"
            ticked={ticked}
            onTick={tick}
          />

          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Date harvested</span>
            <input
              name="date"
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
            <textarea name="notes" rows={2} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
            <span className="text-xs text-zinc-500">Saved on every batch you harvest.</span>
          </label>

          {motherCount > 0 && (
            <p className="text-sm text-amber-700 dark:text-amber-500">
              {motherCount === 1 ? "1 of them is a mother." : `${motherCount} of them are mothers.`}
            </p>
          )}
        </fieldset>
      )}

      {state.error && !pending && state.roomId === roomId && <p className="text-sm text-red-600">{state.error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending || ticked.size === 0}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending
            ? "Harvesting…"
            : ticked.size > 0
              ? `Harvest ${count(ticked.size)}`
              : listed.length > 0
                ? "Tick some batches"
                : "Pick a room"}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}

function Saved({
  saved: { harvested, alreadyHarvested, noPlants },
  roomName,
  onClose,
}: {
  saved: NonNullable<HarvestBatchesState["saved"]>;
  roomName?: string;
  onClose: () => void;
}) {
  const isOne = harvested === 1;
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800">
      <p role="status" className="text-green-700">
        Harvested {count(harvested)}.
        {alreadyHarvested > 0 &&
          ` ${alreadyHarvested} ${alreadyHarvested === 1 ? "was" : "were"} already harvested, so nothing was added to ${alreadyHarvested === 1 ? "it" : "them"}.`}
        {noPlants > 0 && ` ${noPlants} had no plants left, so ${noPlants === 1 ? "it wasn't" : "they weren't"} harvested.`}
      </p>
      <p>
        <Link href="/weigh" className="underline">
          {isOne ? "Weigh it" : "Weigh them"}
        </Link>{" "}
        today if you want a wet weight, since {isOne ? "it loses" : "they lose"} water from now on.
      </p>
      <p>
        {roomName
          ? `${isOne ? "It's" : "They're"} still in ${roomName}.`
          : `${isOne ? "It hasn't" : "They haven't"} been moved.`}{" "}
        To move {isOne ? "it" : "them"} to a drying room, use Move{isOne ? "" : " several"}.
      </p>
      <button type="button" onClick={onClose} className="self-start underline">
        Close
      </button>
    </div>
  );
}

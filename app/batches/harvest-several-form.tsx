"use client";

import { HarvestFor } from "./weight-input";
import Link from "next/link";
import { TaggedQuestion } from "../plants/tagged-question";
import { SprayWarning } from "../programs/spray-views";
import { startTransition, useState } from "react";
import { orNoAnswer, useSaveAction } from "@/app/save-form";
import { harvestBatches, type HarvestBatchesState } from "./actions";
import {
  BatchChecklist,
  BatchRow,
  Fold,
  MotherNote,
  tickedWith,
  type RowBatch,
} from "./batch-checklist";
import { batchAndPlantCount, batchCount, plantCountLabel, plantTotal } from "./batch-count";
import type { RoomOption } from "./batch-form";
import type { FilterBatch, PhenoRef } from "./batch-view";
import { NO_ZONE } from "./checklist-groups";
import { FormBar, KeepInView } from "./form-bar";
import { harvestCheck, isWetWeightDay, strainsOf } from "./harvest";
import { MAX_NOTES_LENGTH } from "./limits";
import { HiddenTicks, useListFilter } from "./list-filter";
import type { SeveralStart } from "./several-start";
import { TestDatabaseNote } from "./test-database";
import { deviceTimeZone, useToday } from "./use-today";
import { tapLinkClass } from "../tap-size";

type Props = {
  /** Every current batch. Only those in flower that match the page's search and filters are listed. */
  batches: (FilterBatch & RowBatch)[];
  /** The archived and split batches, for useListFilter. */
  others: PhenoRef[];
  rooms: RoomOption[];
  /** Opens Move several with these batches ticked, from the message after saving. */
  onMoveThese?: (batchIds: string[]) => void;
};

/** What was saved, and in which room, since the room leaves the list once it's all harvested. */
type FormState = HarvestBatchesState & {
  roomId?: string;
  roomName?: string;
  /** The day it was harvested, as YYYY-MM-DD. */
  day?: string;
  hiddenCount?: number;
};

/** With more strains than this in the room, "By strain" starts folded. */
const FEW_STRAINS = 4;
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/**
 * Logs a harvest on every ticked batch of a room (T91). `start` picks the room and ticks only the
 * batch it came from (T187).
 */
export function HarvestSeveralForm({
  batches,
  others,
  rooms,
  start,
  onMoveThese,
  onClose,
}: Props & { start?: Extract<SeveralStart, { kind: "harvest" }>; onClose: () => void }) {
  const [roomId, setRoomId] = useState(start?.roomId ?? "");
  // Every batch listed in the room when it was picked. One that gets there later, e.g. moved in on another
  // phone or hidden by the filter until then, stays unticked, so it's never harvested unseen.
  const [tickedIds, setTickedIds] = useState<ReadonlySet<string>>(() => new Set(start?.batchIds));
  const [isFromBatch, setIsFromBatch] = useState(start !== undefined && !start.isWholeRoom);
  const [strainsOpen, setStrainsOpen] = useState<boolean>();
  const [pickedDate, setPickedDate] = useState(start?.day);
  const today = useToday();
  const { matching, isFiltered, filterName } = useListFilter(batches, others, rooms);

  const roomOf = new Map(
    rooms.flatMap((r) => r.tables.flatMap((t) => t.zones.map((z) => [z.id, r.id] as const))),
  );
  const inRoom = (id: string, check: ReturnType<typeof harvestCheck>, from = matching) =>
    from.filter(
      (b) => (roomOf.get(b.zoneId ?? "") ?? NO_ZONE) === id && harvestCheck(b) === check,
    );
  const options = [...rooms, { id: NO_ZONE, name: "No zone yet" }]
    .map(({ id, name }) => ({
      id,
      name,
      size: inRoom(id, "harvest").length,
      total: inRoom(id, "harvest", batches).length,
    }))
    // The picked room stays while the filter hides all of it, so what's typed isn't lost.
    .filter((r) => r.size > 0 || (r.id === roomId && r.total > 0));
  const isRoomPicked = options.some((r) => r.id === roomId);
  const listed = inRoom(roomId, "harvest");
  const emptyCount = inRoom(roomId, "no plants").length;
  const ticked = new Set(listed.map((b) => b.id).filter((id) => tickedIds.has(id)));
  // Only those that could still be harvested here, not ones another phone harvested or moved.
  const hiddenCount =
    inRoom(roomId, "harvest", batches).filter((b) => tickedIds.has(b.id)).length - ticked.size;
  const plantCount = plantTotal(listed.filter((b) => ticked.has(b.id)));
  const mothers = listed.filter((b) => b.isMother && ticked.has(b.id));
  const strains = strainsOf(listed);
  const tick = (ids: string[], isTicked: boolean) =>
    setTickedIds((prev) => tickedWith(prev, ids, isTicked));

  const [state, save, pending] = useSaveAction(
    async (_prev: FormState, formData: FormData): Promise<FormState> => ({
      // Caught here, since an answer without its room isn't shown.
      ...(await orNoAnswer(() => harvestBatches(formData))),
      roomId,
      roomName: String(formData.get("roomName") ?? ""),
      day: String(formData.get("date") ?? ""),
      hiddenCount,
    }),
    {},
  );

  if (state.saved) {
    return (
      <KeepInView key="saved">
        <Saved
          saved={state.saved}
          onMoveThese={onMoveThese}
          roomName={state.roomName}
          day={state.day ?? ""}
          hiddenCount={state.hiddenCount ?? 0}
          onClose={onClose}
        />
      </KeepInView>
    );
  }

  return (
    <KeepInView key="form">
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
        <h2 tabIndex={-1} className="font-medium">Harvest several batches</h2>

        {isFiltered && (
          <p className="text-sm text-zinc-600 wrap-anywhere dark:text-zinc-400">
            {options.some((r) => r.size > 0)
              ? `Only batches matching ${filterName} are listed.`
              : `No batches in flower match ${filterName}. Change the search or filters below to list some.`}
          </p>
        )}

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Room</span>
          <select
            required
            value={isRoomPicked ? roomId : ""}
            onChange={(e) => {
              setRoomId(e.target.value);
              setIsFromBatch(false);
              setTickedIds(new Set(inRoom(e.target.value, "harvest").map((b) => b.id)));
            }}
            disabled={pending}
            className={inputClass}
          >
            <option value="">Pick a room</option>
            {options.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({isFiltered ? `${r.size} of ${r.total}` : r.size} in flower)
              </option>
            ))}
          </select>
        </label>

        {isRoomPicked && (
          // A tick changed while saving wouldn't count.
          <fieldset disabled={pending} className="contents">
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

            <HarvestFor />

            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium">Notes (optional)</span>
              <textarea name="notes" defaultValue={start?.notes} rows={2} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
              <span className="text-xs text-zinc-500">Saved on every batch you harvest.</span>
            </label>

            <p className="text-sm font-medium">Which batches?</p>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {listed.length === 0
                ? "The search or filters hide every batch in flower here."
                : isFromBatch
                  ? `Only ${start && start.batchIds.length > 1 ? "the batches on the table you came from are" : "the batch you came from is"} ticked. Tick the others you're cutting.`
                  : "The batches listed when you picked the room are ticked. Untick the ones you're not cutting."}
              {listed.length > 0 &&
                isFiltered &&
                " Any that show up when you change the search or filters start unticked."}
              {emptyCount > 0 && ` ${batchCount(emptyCount)} with no plants left ${emptyCount === 1 ? "isn't" : "aren't"} listed.`}
            </p>

            {listed.length > 1 && (
              <button
                type="button"
                onClick={() => tick(listed.map((b) => b.id), ticked.size < listed.length)}
                className="min-h-11 self-start text-sm underline"
              >
                {ticked.size < listed.length ? "Tick" : "Untick"} all {listed.length} listed
              </button>
            )}

            {strains.length > 1 && (
              <Fold
                title="By strain"
                details={`${strains.length} strains`}
                isOpen={strainsOpen ?? strains.length <= FEW_STRAINS}
                onToggle={() => setStrainsOpen(!(strainsOpen ?? strains.length <= FEW_STRAINS))}
              >
                <div className="flex flex-col gap-2">
                  {strains.map((s) => {
                    const tickedCount = s.batchIds.filter((id) => ticked.has(id)).length;
                    const inStrain = listed.filter((b) => b.strainId === s.id);
                    const tickedPlants = plantTotal(inStrain.filter((b) => ticked.has(b.id)));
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
                            {tickedCount} of {s.batchIds.length} ticked ({tickedPlants} of{" "}
                            {plantCountLabel(plantTotal(inStrain))})
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </Fold>
            )}

            <BatchChecklist
              items={listed.map((b) => ({
                value: b.id,
                zoneId: b.zoneId,
                isMother: b.isMother,
                plantCount: b.plantCount,
                content: <BatchRow batch={b} />,
              }))}
              rooms={rooms}
              name="batchId"
              ticked={ticked}
              onTick={tick}
            />
            <SprayWarning batchIds={[...ticked]} day={pickedDate} />
            <TaggedQuestion batchIds={[...ticked]} day={pickedDate} />
          </fieldset>
        )}

        {/* Outside the fieldset, so Cancel is there before a room is picked. */}
        <FormBar
          buttons={
            <>
              <button
                type="submit"
                disabled={pending || ticked.size === 0}
                className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
              >
                {pending
                  ? "Harvesting…"
                  : ticked.size > 0
                    ? `Harvest ${batchAndPlantCount(ticked.size, plantCount)}`
                    : isRoomPicked
                      ? "Tick some batches"
                      : "Pick a room"}
              </button>
              <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
                Cancel
              </button>
            </>
          }
        >
          {state.error && !pending && state.roomId === roomId && (
            <p role="alert" className="text-sm text-red-600">
              {state.error}
            </p>
          )}
          <MotherNote mothers={mothers} />
          <TestDatabaseNote />
          <HiddenTicks count={hiddenCount} verb="harvested" />
        </FormBar>
      </form>
    </KeepInView>
  );
}

function Saved({
  saved: { harvested, plants, alreadyHarvested, noPlants, batchIds },
  roomName,
  day,
  hiddenCount,
  onMoveThese,
  onClose,
}: {
  saved: NonNullable<HarvestBatchesState["saved"]>;
  onMoveThese?: (batchIds: string[]) => void;
  roomName?: string;
  day: string;
  hiddenCount: number;
  onClose: () => void;
}) {
  const isOne = harvested === 1;
  const isWetDay = isWetWeightDay(day, useToday());
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800">
      <p role="status" className="text-green-700">
        Harvested {batchAndPlantCount(harvested, plants)}.
        {alreadyHarvested > 0 &&
          ` ${batchCount(alreadyHarvested)} ${alreadyHarvested === 1 ? "was" : "were"} already harvested, so nothing was added to ${alreadyHarvested === 1 ? "it" : "them"}.`}
        {noPlants > 0 && ` ${batchCount(noPlants)} had no plants left, so ${noPlants === 1 ? "it wasn't" : "they weren't"} harvested.`}
      </p>
      <HiddenTicks count={hiddenCount} verb="harvested" isSaved />
      <p>
        <Link href="/weigh" className={tapLinkClass}>
          {isOne ? "Weigh it" : "Weigh them"}
        </Link>
        {isWetDay &&
          ` today if you want a wet weight, since ${isOne ? "it loses" : "they lose"} water from now on.`}
      </p>
      <p>
        {roomName
          ? `${isOne ? "It's" : "They're"} still in ${roomName}.`
          : `${isOne ? "It hasn't" : "They haven't"} been moved.`}{" "}
        To move {isOne ? "it" : "them"} to a drying room or freezer, use{" "}
        {onMoveThese ? (
          <>
            <button type="button" onClick={() => onMoveThese(batchIds)} className="underline">
              Move several
            </button>
            , with {isOne ? "it" : "them"} already ticked.
          </>
        ) : (
          `Move${isOne ? "" : " several"}.`
        )}
      </p>
      <button type="button" onClick={onClose} className="self-start underline">
        Close
      </button>
    </div>
  );
}

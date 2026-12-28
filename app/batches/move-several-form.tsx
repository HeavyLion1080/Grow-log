"use client";

import { isPutAway } from "./batch-status";
import { isHarvestRoom } from "../../db/room-types";
import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import Link from "next/link";
import { moveBatches, type MoveBatchesState } from "./actions";
import { BatchChecklist, BatchRow, MotherNote, tickedWith, type RowBatch } from "./batch-checklist";
import { batchAndPlantCount, batchCount, plantTotal } from "./batch-count";
import type { RoomOption } from "./batch-form";
import { BatchNames } from "./batch-names";
import type { FilterBatch, PhenoRef } from "./batch-view";
import { FormBar, KeepInView } from "./form-bar";
import { TaggedQuestion } from "../plants/tagged-question";
import { SprayWarning } from "../programs/spray-views";
import { askedBatchIds, harvestCheck, pageHarvestSeveral } from "./harvest";
import {
  addHarvestAnswer,
  AskedWeight,
  HarvestAnswers,
  HarvestQuestionText,
  isHarvestWeightChange,
  keepEnterFromAnswering,
} from "./harvest-question";
import { HiddenTicks, useListFilter } from "./list-filter";
import { MoveFields, roomTypeOf } from "./move-form";
import { formatDay } from "./format-day";
import { pollenAhead, pollenMarks } from "./pollen";
import { PollenAheadNote } from "./pollen-ahead";
import { useZoneUse } from "./zone-use-provider";
import type { SeveralStart } from "./several-start";
import { TestDatabaseNote } from "./test-database";
import { deviceTimeZone, useToday } from "./use-today";
import { tapLinkClass } from "../tap-size";

type Named = { id: string; name: string };
/** What was saved, how many ticked batches the filter hid, and the ones that couldn't be harvested with it (T221). */
type FormState = MoveBatchesState & { hiddenCount?: number; notHarvested?: Named[] };
const initialState: FormState = {};

type Props = {
  /** Every current batch. Only those that match the page's search and filters are listed (T96). */
  batches: (FilterBatch & RowBatch)[];
  /** The archived and split batches, for useListFilter. */
  others: PhenoRef[];
  rooms: RoomOption[];
};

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

/**
 * A checklist of batches to move together. `start` ticks some and fills in what was already picked.
 */
export function MoveSeveralForm({
  batches,
  others,
  rooms,
  start,
  onClose,
}: Props & { start?: Extract<SeveralStart, { kind: "move" }>; onClose: () => void }) {
  // Also the ones the filter hides now, so a grower can tick one strain, then another.
  const [tickedIds, setTickedIds] = useState<ReadonlySet<string>>(() => {
    if (!start?.isHarvest) return new Set(start?.batchIds);
    // Not one that was hung on another phone since the room's page loaded: it would move again.
    const ready = new Set(batches.filter((b) => harvestCheck(b) === "harvest").map((b) => b.id));
    return new Set(start.batchIds.filter((id) => ready.has(id)));
  });
  const { matching, isFiltered, filterName, stage } = useListFilter(batches, others, rooms);

  // Only batches still on the list, in case one left it while this was open.
  const ticked = matching.filter((b) => tickedIds.has(b.id));
  const tickedCount = ticked.length;
  const hiddenCount = batches.filter((b) => tickedIds.has(b.id)).length - tickedCount;

  const nameOf = (id: string) => {
    const b = batches.find((other) => other.id === id);
    return b && `${b.strainName} #${b.phenoNumber} ${b.label}`;
  };
  // The page's own question, as soon as a drying zone is picked (T214). It follows the ticks, the
  // filter, the zone and the date. The server's comes first until something changes, like in Move.
  const today = useToday();
  const [zoneId, setZoneId] = useState(start?.zoneId ?? "");
  const [pickedDay, setPickedDay] = useState(start?.day);
  const { question: pageQuestion, guessedLater } = pageHarvestSeveral(
    ticked,
    zoneId,
    roomTypeOf(rooms, zoneId),
    pickedDay ?? today,
    deviceTimeZone(),
  );
  const guessedNames = guessedLater.map((b): Named => ({ id: b.id, name: nameOf(b.id) ?? b.label }));

  const [state, save, pending] = useSaveAction(
    async (_prev: FormState, formData: FormData): Promise<FormState> => ({
      ...(await moveBatches(formData)),
      hiddenCount,
      // Named now, since one can leave the list with the save.
      notHarvested: guessedNames,
    }),
    initialState,
    (s) => s.saved !== undefined,
  );

  // The question is about these batches and what was picked then, so changing anything takes it away.
  const tickedKey = ticked.map((b) => b.id).join(" ");
  const [changedAfter, setChangedAfter] = useState<FormState>();
  const [askedFor, setAskedFor] = useState("");
  const serverQuestion =
    changedAfter === state || askedFor !== tickedKey ? undefined : state.askHarvest;
  const question = serverQuestion ?? pageQuestion;
  const pollen = pollenAhead(
    useZoneUse() ?? {},
    rooms,
    zoneId,
    ticked.map((b) => ({ id: b.id, strainName: b.strainName, phenoNumber: b.phenoNumber, label: b.label, ...pollenMarks(b) })),
  );
  const isDryingZone = isHarvestRoom(roomTypeOf(rooms, zoneId));
  // Named, so a typed weight goes on the right batch.
  const weighedName = question?.batches === 1 ? nameOf(askedBatchIds(question)[0]) : undefined;

  if (state.saved) {
    const { harvested, isWeighed, moved, plants, skipped, withLaterMove, withMovedStart, startMovedTo } = state.saved;
    const unmoved = new Set(state.needStartFix?.map((b) => b.id));
    const notHarvested = (state.notHarvested ?? []).filter(
      // Nor one that was harvested on another phone since.
      ({ id }) => !unmoved.has(id) && (batches.find((b) => b.id === id)?.stage ?? "Flower") === "Flower",
    );
    return (
      <KeepInView key="saved">
        <div className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800">
          <p className="text-green-700">
            Moved {batchAndPlantCount(moved, plants)}.
            {harvested > 0 &&
              ` Harvested ${harvested === moved ? (moved === 1 ? "it" : "all of them") : `${harvested} of them`} too${isWeighed ? ", with the wet weight." : ", with no weight yet."}`}
            {harvested > 0 && !isWeighed && (
              <>
                {" "}
                Add it under{" "}
                <Link href="/weigh" className={tapLinkClass}>
                  Weights
                </Link>
                .
              </>
            )}
            {skipped > 0 && ` ${batchCount(skipped)} ${skipped === 1 ? "was" : "were"} already there.`}
            {withLaterMove > 0 &&
              ` The current zone didn't change for ${batchCount(withLaterMove)} because of a later move.`}
          </p>
          <HiddenTicks count={state.hiddenCount ?? 0} verb="moved" isSaved />
          <StartFixNote batches={state.needStartFix} />
          {notHarvested.length > 0 && (
            <p className="text-amber-700 dark:text-amber-500">
              Moved, but still in flower: <BatchNames batches={notHarvested} />. The flower date is only a guess, and
              it&apos;s later than this move, so no harvest was logged. Fix that date with &quot;Fix a mistake&quot;, then
              log the harvest.
            </p>
          )}
          {startMovedTo && (
            <p className="text-amber-700 dark:text-amber-500">
              The start date was only a guess for {batchCount(withMovedStart)}, so it moved back to{" "}
              {formatDay(startMovedTo)} to fit. It&apos;s still tagged as estimated.
            </p>
          )}
          <button type="button" onClick={onClose} className="self-start underline">
            Close
          </button>
        </div>
      </KeepInView>
    );
  }

  const tick = (ids: string[], isTicked: boolean) =>
    setTickedIds((prev) => tickedWith(prev, ids, isTicked));
  // Dried ones are folded away on the list, so Tick all leaves them out unless that stage is picked.
  const tickable = matching.filter((b) => isPutAway(stage) || !isPutAway(b.stage));
  const isAllTicked = tickable.every((b) => tickedIds.has(b.id));
  const driedCount = matching.length - tickable.length;

  return (
    <KeepInView key="form">
      <form
        // Not action={save}: React clears the form after an action, even a failed one.
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          formData.set("timeZone", deviceTimeZone());
          addHarvestAnswer(formData, (e.nativeEvent as SubmitEvent).submitter, question);
          setAskedFor(tickedKey);
          startTransition(() => save(formData));
        }}
        onChange={(e) => {
          if (!isHarvestWeightChange(e)) setChangedAfter(state);
        }}
        onKeyDown={(e) => keepEnterFromAnswering(e, question)}
        className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
      >
        <h2 tabIndex={-1} className="font-medium">Move several batches</h2>

        {/* Too long for the bar, so the page goes to it instead. */}
        {state.error && !pending && state.needStartFix && (
          <KeepInView on={state}>
            <div className="text-sm">
              <StartFixNote batches={state.needStartFix} />
            </div>
          </KeepInView>
        )}

        <p className="text-sm font-medium">Move to</p>
        <MoveFields rooms={rooms} start={start} onZoneChange={setZoneId} onDateChange={setPickedDay} />
        {start?.isHarvest && !isDryingZone && (
          <p role="status" className={`text-sm ${zoneId ? "text-amber-700 dark:text-amber-500" : "text-zinc-600 dark:text-zinc-400"}`}>
            {zoneId
              ? "This isn't a drying room or freezer, so only the move is saved, not the harvest."
              : "Pick a zone in a drying room or freezer, so the harvest is saved with the move. Everything in flower is ticked: untick what goes to another zone, or isn't cut yet."}
          </p>
        )}

        <p className="text-sm font-medium">Which batches?</p>

        {isFiltered && (
          <p className="text-sm text-zinc-600 wrap-anywhere dark:text-zinc-400">
            {matching.length === 0
              ? `No batches match ${filterName}. Change the search or filters below to list some.`
              : `Only batches matching ${filterName} are listed: ${matching.length} of ${batches.length}.`}
          </p>
        )}
        {isFiltered && tickable.length > 1 && (
          <button
            type="button"
            onClick={() => tick(tickable.map((b) => b.id), !isAllTicked)}
            className="min-h-11 self-start text-sm underline"
          >
            {isAllTicked ? "Untick" : "Tick"} all {tickable.length} listed
            {driedCount > 0 && ` (not the ${driedCount} dried)`}
          </button>
        )}

        <BatchChecklist
          items={matching.map((b) => ({
            value: b.id,
            zoneId: b.zoneId,
            isMother: b.isMother,
            plantCount: b.plantCount,
            isLeftOut: !isPutAway(stage) && isPutAway(b.stage),
            content: <BatchRow batch={b} />,
          }))}
          rooms={rooms}
          name="batchId"
          ticked={tickedIds}
          onTick={tick}
        />

        <PollenAheadNote found={pollen} />
        {/* Which ones the bar's line is about. Too long for the bar itself. */}
        {guessedLater.length > 0 && (
          <p className="text-sm text-amber-700 dark:text-amber-500">
            The harvest can&apos;t be logged with this move on{" "}
            <BatchNames batches={guessedNames} />
            . The flower date is later than the move, but it&apos;s only a guess. If they were in
            flower by then, fix that date first with &quot;Fix a mistake&quot;.
          </p>
        )}

        {question && weighedName && <AskedWeight question={question} name={weighedName} />}
        {question && <SprayWarning batchIds={askedBatchIds(question)} day={question.day} />}
        {question && <TaggedQuestion batchIds={askedBatchIds(question)} day={question.day} />}

        <FormBar
          buttons={
            <>
              {question ? (
                <HarvestAnswers isMany={question.moving > 1} disabled={pending} />
              ) : (
                <button
                  type="submit"
                  disabled={pending || tickedCount === 0}
                  className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
                >
                  {pending
                    ? "Moving…"
                    : tickedCount === 0
                      ? "Tick some batches"
                      : `Move ${batchAndPlantCount(tickedCount, plantTotal(ticked))}`}
                </button>
              )}
              <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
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
          {/* First, so it's never scrolled out of sight under the question. */}
          {guessedLater.length > 0 && (
            <p role="status" className="text-sm font-medium text-amber-700 dark:text-amber-500">
              No harvest for {batchAndPlantCount(guessedLater.length, plantTotal(guessedLater))}: the
              flower date is a guess. See under the list.
            </p>
          )}
          {pollen && (
            <p role="status" className="text-sm text-amber-700 dark:text-amber-500">
              A male or herm would be with batches in flower. See under the list.
            </p>
          )}
          {question && (
            <HarvestQuestionText
              question={question}
              batchName={nameOf}
              isLive={serverQuestion === undefined}
            />
          )}
          <MotherNote mothers={ticked.filter((b) => b.isMother)} />
          <TestDatabaseNote />
          <HiddenTicks count={hiddenCount} verb="moved" />
        </FormBar>
      </form>
    </KeepInView>
  );
}

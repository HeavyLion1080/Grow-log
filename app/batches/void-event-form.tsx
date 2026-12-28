"use client";

import { startTransition, useState } from "react";
import { orNoAnswer, useSaveAction } from "@/app/save-form";
import type { EventType } from "@/db/event-types";
import type { Aspect, PlantPart } from "@/db/see-and-do";
import { WEIGHED_AS_NAMES, type WeighedAs } from "@/db/weighed-as";
import { TagPicker } from "../notes/tag-picker";
import { sameTags, tagNames } from "../notes/tag-checks";
import { useTags } from "../notes/tags-provider";
import { tableName, zoneName } from "../rooms/zone-names";
import {
  fixDetails,
  fixEventDate,
  fixHeight,
  fixMoveZone,
  fixNoteTags,
  fixNoteText,
  fixStartKind,
  fixWeight,
  voidEvent,
  type FixDateState,
  type FixZoneState,
  type VoidState,
} from "./actions";
import type { RoomOption } from "./batch-form";
import { BatchChecklist, tickedWith } from "./batch-checklist";
import { BatchLink } from "./batch-links";
import { batchCount } from "./batch-count";
import { BatchNames } from "./batch-names";
import { isHarvest, isStart } from "./batch-status";
import { stillStartsStage, type StageStart } from "./day-counter";
import { EstimatedTag } from "./estimated-tag";
import { EVENT_NAMES } from "./event-names";
import type { SmokeScores } from "@/db/smoke-review";
import { fixBlocker, type Fix } from "./fix-blockers";
import { StepDateField } from "./existing-fields";
import { harvestSavedWithMove, moveSavedOnStage, moveSavedWithHarvest, splitNotes } from "./existing-steps";
import { formatHeight, toInches } from "./growth";
import { DetailsInput } from "./see-inputs";
import type { Recipe } from "../recipes/recipes";
import { WaterFields } from "./water-fields";
import type { WateringInfo } from "./watering";
import { HeightInput } from "./height-input";
import { MAX_NOTES_LENGTH } from "./limits";
import { formatDay, formatTime, shortDay } from "./format-day";
import { isSameText, lineChange, withLineChange } from "./line-change";
import { MovedStartNote } from "./moved-start-note";
import {
  isSharedStep,
  sameDayEvents,
  sameDayMoves,
  sameDayNotes,
  sameDayToAdd,
  sameDayToUndo,
  type MoveOption,
  type NoteOption,
  type StageEventOption,
} from "./same-day";
import { popFix, type PopStart } from "./seed-pop";
import { TestDatabaseNote } from "./test-database";
import { deviceTimeZone } from "./use-today";
import { WeightInput } from "./weight-input";
import { formatGrams, isWeightType } from "./weights";
import { ZonePick } from "./zone-pick";
import { pickable } from "./zone-search";

/** What was wrong with the event. */
const FIXES = [
  ["date", "Wrong date"],
  // Only if the batch's start (T222) or a harvest (T127) is listed.
  ["kind", "Seed or clone, to dry or frozen"],
  ["zone", "Wrong zone"],
  ["weight", "Wrong weight"],
  // Heights only (T25), so it's only offered on a batch that has one.
  ["height", "Wrong height"],
  // Ratings, problems, trainings and responses only (T26, T116, T27).
  ["details", "Wrong choice or number"],
  ["text", "Wrong text"],
  // Notes only (T61), so it's only offered on a batch that has one.
  ["tags", "Wrong tags"],
  // Not a mistake, but saved like one: a follow-up under the notes (T172).
  ["add", "Add to notes"],
  ["void", "Didn't happen"],
] as const;

/** `pickedFor` is what was picked in the form when it was sent, from pickedKey. */
type FixState = FixDateState & FixZoneState & VoidState & { pickedFor?: string };
const initialState: FixState = {};

/** A choice in "What was wrong?", filled in once picked. */
const fixChoiceClass = [
  "flex min-h-11 cursor-pointer items-center gap-2 rounded border border-zinc-300 px-3 text-sm",
  "has-checked:border-zinc-900 has-checked:bg-zinc-900 has-checked:text-white",
  "has-focus-visible:outline-2 has-focus-visible:outline-offset-2",
  "dark:border-zinc-700 dark:has-checked:border-zinc-100 dark:has-checked:bg-zinc-100",
  "dark:has-checked:text-zinc-900",
].join(" ");
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

export type VoidChoice = {
  id: string;
  type: EventType;
  occurredAt: Date;
  /** The date is a guess. */
  isEstimated: boolean;
  /** Moves only: where it went. */
  zoneId: string | null;
  zoneName?: string;
  lossCount: number | null;
  /** Harvests and dry dones only, if weighed. */
  weightGrams: number | null;
  /** Weighed harvests only. */
  weighedAs: WeighedAs | null;
  /** Heights only (T25). */
  heightCm: number | null;
  notes: string | null;
  /** Ratings, problems, trainings and follow-ups only: what it says, and what that's made of. */
  title?: string;
  aspect?: Aspect | null;
  detail?: string | null;
  score?: number | null;
  /** Trichomes only (T306). */
  cloudyPercent?: number | null;
  /** Problems only (T252). */
  plantPart?: PlantPart | null;
  /** Trimmed weights and dry dones only (T81, T89). */
  trimGrams?: number | null;
  larfGrams?: number | null;
  outGrams?: number | null;
  meterReading?: number | null;
  /** Smoke reviews only (T29). */
  review?: SmokeScores | null;
  reviewer?: string | null;
  /** Waterings only (T117). */
  watering?: WateringInfo;
  follows?: "training" | "problem";
  /** Tasks only (T18): what it was. */
  taskName?: string;
  /** Notes only, if it has any (T61). */
  tagIds?: string[];
  /** Moves only: its zone was fixed at some point (T198). */
  isZoneFixed?: boolean;
  /** Why this event can't be voided, if it can't. */
  voidBlocker?: string;
  /** Why this event can't get a new date, if it can't. */
  dateFixBlocker?: string;
  /** Why this event can't get another zone, if it can't. */
  zoneFixBlocker?: string;
  /**
   * Why this event can't get another weight, if it can't (T162): like voiding, except on an
   * archived batch. `loadBatches` always works it out.
   */
  weightFixBlocker?: string;
};

/** One other batch in the "also" list: a stage event (T57, T101) or a move (T41b). */
type AlsoItem = Pick<
  StageEventOption,
  | "eventId"
  | "zoneId"
  | "name"
  | "label"
  | "splitInto"
  | "weightGrams"
  | "isEstimated"
  | "harvestMoveId"
  | "isHarvestMoveOnly"
  | "isHarvestMoveZoneFixed"
  | "stage"
> & {
  /** Archived already, so it starts unticked, unless the picked one is too. Only for its notes. */
  isArchived?: boolean;
  /** A move saved at another time than the picked one, so it starts unticked. */
  isApart?: boolean;
  /** Moves only: its zone was fixed already (T173). */
  isZoneFixed?: boolean;
  /** The same event on a nearby day (T85), so it starts unticked. */
  isNearby?: boolean;
  occurredAt?: Date;
  hasLaterMove?: boolean;
  /** Which spot it goes to, if the whole table was wrong (T173). */
  step?: string;
};

type Props = {
  batchId: string;
  events: VoidChoice[];
  rooms: RoomOption[];
  /** The event that started the current stage. Left out if the list shows no day count for it. */
  stageStart?: StageStart;
  /** When each batch of its seed pop was sown, if it came from one. */
  pop?: PopStart[];
  /** Every batch's stage events, so one can change (T57) or be undone (T101) along with this one's. */
  stageEvents?: StageEventOption[];
  /** Every batch's own moves, so one's zone can change along with this one's (T41b). */
  moveEvents?: MoveOption[];
  /** Notes that several batches share a line of, to fix it on all of them at once (T200). */
  sharedNotes?: NoteOption[];
  /** For fixing a watering (T283), hidden ones too. */
  recipes?: Recipe[];
  /** The batch was split, so it can't take new events. */
  isSplit?: boolean;
  /** The batch this one was split from, where its earlier events are. */
  splitFrom?: { id: string; label: string };
  /**
   * An archived batch: `events` are its notes, which can be fixed any way (T158), and its harvests
   * and dry dones, which can only get another weight (T162).
   */
  isArchived?: boolean;
};

/** A Fix a mistake button that lists the batch's events, and fixes or voids the one picked. */
export function VoidEvent(props: Props) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="mt-2 rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
      >
        Fix a mistake
      </button>
    );
  }
  return <VoidForm {...props} onClose={() => setIsOpen(false)} />;
}

function VoidForm({
  batchId,
  events,
  rooms,
  stageStart,
  pop = [],
  stageEvents = [],
  moveEvents = [],
  sharedNotes = [],
  recipes,
  isSplit = false,
  splitFrom,
  isArchived = false,
  onClose,
}: Props & { onClose: () => void }) {
  const [fix, setFix] = useState<Fix>("date");
  const isDateFix = fix === "date";
  const [pickedId, setPickedId] = useState("");
  const tagNameById = new Map(useTags().map((t) => [t.id, t.name]));
  const [isPopTicked, setIsPopTicked] = useState(true);
  const [pickedZoneId, setPickedZoneId] = useState("");
  // The whole table was wrong (T173), for one move, and the right one.
  const [tableFor, setTableFor] = useState<string>();
  const [rightTableId, setRightTableId] = useState("");
  // The two tables were mixed up, so the right one's batches go to this one (T270).
  const [isSwap, setIsSwap] = useState(false);
  // What's typed as the right text, and for which event, to find the same typo on other batches (T200).
  const [typed, setTyped] = useState<{ for: string; text: string }>();
  const blockerOf = (e: VoidChoice) => fixBlocker(fix, e);
  // Nothing is picked if switching to another fix blocked the event.
  const picked = events.find((e) => e.id === pickedId && !blockerOf(e));
  const isNote = picked?.type === "note";
  // Listed newest first. Moves stay locked after a split.
  const takesMove =
    picked && !isSplit && moveSavedOnStage(events.toReversed(), picked, deviceTimeZone());
  const wholePop =
    isDateFix && picked?.type === "sown" ? popFix(pop, batchId, deviceTimeZone()) : undefined;
  const isPopFix = wholePop !== undefined && isPopTicked;
  // Other batches with the same stage event on the same day, to change along with this one.
  const pickedStep =
    picked && isSharedStep(picked.type)
      ? { ...picked, eventId: picked.id, type: picked.type, batchId }
      : undefined;
  const sameDay =
    isDateFix && pickedStep && !isArchived ? sameDayEvents(stageEvents, pickedStep, deviceTimeZone()) : undefined;
  // The same, to undo along with this one.
  const toUndo =
    fix === "void" && pickedStep && !isArchived
      ? sameDayToUndo(stageEvents, pickedStep, deviceTimeZone())
      : undefined;
  // The same, to add this follow-up to their notes too (T179).
  const toAdd =
    fix === "add" && pickedStep
      ? sameDayToAdd(stageEvents, pickedStep, deviceTimeZone())
      : undefined;
  // Other batches with the same line in their notes, or the same note, to fix along with this one (T200).
  const ownNotes = picked ? (splitNotes(picked).own ?? "") : "";
  const change = fix === "text" && picked && typed?.for === picked.id ? lineChange(ownNotes, typed.text) : undefined;
  const toFix =
    picked && (change || (isNote && (fix === "tags" || fix === "void")))
      ? sameDayNotes(sharedNotes, { ...picked, batchId }, deviceTimeZone(), (e) =>
          change ? withLineChange(e.notes, change) !== undefined : isSameText(e.notes, ownNotes) && sameTags(e.tagIds, picked.tagIds),
        )
      : undefined;
  // Other batches moved to the same zone on the same day, to change along with this one (T41b).
  const sameMoves =
    fix === "zone" && picked?.type === "moved" && picked.zoneId
      ? sameDayMoves(
          moveEvents,
          { ...picked, eventId: picked.id, batchId, zoneId: picked.zoneId },
          deviceTimeZone(),
        )
      : undefined;
  const wrongTable =
    sameMoves && rooms.flatMap((r) => r.tables).find((t) => t.zones.some((z) => z.id === picked?.zoneId));
  const isTable = wrongTable !== undefined && tableFor === picked?.id;
  const rightTables = pickable(rooms).flatMap((r) =>
    r.tables.filter((t) => t.id !== wrongTable?.id).map((t) => ({ id: t.id, name: tableName(r.name, t.name), zones: t.zones })),
  );
  const rightTable = rightTables.find((t) => t.id === rightTableId);
  const tableMoves =
    isTable && picked?.zoneId
      ? sameDayMoves(
          moveEvents,
          { ...picked, eventId: picked.id, batchId, zoneId: picked.zoneId },
          deviceTimeZone(),
          new Set([...wrongTable.zones, ...(isSwap && rightTable ? rightTable.zones : [])].map((z) => z.id)),
        )
      : undefined;
  // How many went to the right table that day, so a mix-up of two tables can be asked about.
  const onRightTable =
    isTable && rightTable && picked?.zoneId
      ? sameDayMoves(moveEvents, { ...picked, eventId: picked.id, batchId, zoneId: picked.zoneId }, deviceTimeZone(), new Set(rightTable.zones.map((z) => z.id))).listed.length
      : 0;
  const spotOf = (z: { label: string; spot?: string }) => z.spot ?? z.label;
  /** "A1 to B2", or that there's no such spot. */
  const tableStep = (zoneId: string) => {
    const back = rightTable?.zones.find((z) => z.id === zoneId);
    const from = back ?? wrongTable?.zones.find((z) => z.id === zoneId);
    const target = back ? wrongTable : rightTable;
    if (!from || !target) return from?.label;
    const to = target.zones.find((z) => spotOf(z) === spotOf(from));
    return to ? `${from.label} to ${target.name} · ${to.label}` : `${from.label}: no such spot there`;
  };
  const togetherIds = new Set(sameMoves?.together.map((e) => e.eventId));
  const alsoListed: AlsoItem[] =
    tableMoves?.listed.map((e) => ({ ...e, zoneId: e.currentZoneId, weightGrams: null, step: tableStep(e.zoneId) })) ??
    sameMoves?.listed.map((e) => ({
      ...e,
      zoneId: e.currentZoneId,
      weightGrams: null,
      isApart: !togetherIds.has(e.eventId),
    })) ??
    (sameDay && [
      ...sameDay.goesAlong,
      // On a nearby day (T85): listed with its day, unticked until the grower ticks it.
      ...sameDay.nearby.map((e) => ({ ...e, isNearby: true })),
    ]) ??
    toUndo?.listed ??
    toAdd?.listed ??
    toFix ??
    [];
  // Which event and fix the "also" box was ticked for, and the batches unticked since. With the fix,
  // so batches ticked for another date are never undone by switching to Didn't happen.
  // With the lines that change too, so ticks never go along to batches found by another line (T200).
  const alsoKey = `${fix} ${picked?.id}${isTable ? " table" : ""}${change ? ` ${change.from.join("\n")}` : ""}`;
  const [alsoFor, setAlsoFor] = useState<string>();
  const [untickedIds, setUntickedIds] = useState<ReadonlySet<string>>(new Set());
  const isAlso = alsoListed.length > 0 && alsoFor === alsoKey;
  const alsoTicked = isAlso ? alsoListed.filter((e) => !untickedIds.has(e.eventId)) : [];
  const archivedCount = (sameDay ?? toUndo ?? tableMoves ?? sameMoves)?.archived ?? 0;
  const weighedTicked = toUndo
    ? alsoTicked.filter((e) => e.weightGrams !== null).length + (picked?.weightGrams != null ? 1 : 0)
    : 0;
  const isMulti = alsoTicked.length > 0;
  // The move saved with a harvest, to change or undo along with it (T154). Listed newest first.
  const harvestMove =
    picked && isHarvest(picked.type) && (isDateFix || fix === "void")
      ? moveSavedWithHarvest(events.toReversed(), picked)
      : undefined;
  const othersWithMove = picked && isHarvest(picked.type) ? alsoTicked.filter((e) => e.harvestMoveId) : [];
  const offersHarvestMove = harvestMove !== undefined || othersWithMove.length > 0;
  // Undoing a batch's only move isn't possible, so then only its harvest is undone.
  const harvestMoveBlocker = fix === "void" ? harvestMove?.voidBlocker : undefined;
  const keepsOnlyMove = (e: AlsoItem) => fix === "void" && e.isHarvestMoveOnly === true;
  const othersMovable = othersWithMove.filter((e) => !keepsOnlyMove(e));
  // It starts ticked. Undoing one whose zone the grower fixed would drop the right zone (T198), so those
  // have a tick of their own, which doesn't (T220). Both are for every batch, remembered per event and fix.
  const movableCount = (harvestMove && !harvestMoveBlocker ? 1 : 0) + othersMovable.length;
  const fixedZones =
    fix === "void"
      ? (harvestMove?.isZoneFixed && !harvestMoveBlocker ? 1 : 0) +
        othersMovable.filter((e) => e.isHarvestMoveZoneFixed).length
      : 0;
  const [harvestMoveTick, setHarvestMoveTick] = useState<{ key: string; isTicked: boolean }>();
  const [fixedTick, setFixedTick] = useState<string>();
  const canTakeMoves = movableCount > fixedZones;
  const isHarvestMoveTicked = canTakeMoves && (harvestMoveTick?.key === alsoKey ? harvestMoveTick.isTicked : true);
  const isFixedTicked = fixedZones > 0 && fixedTick === alsoKey;
  const takesHarvestMoves = offersHarvestMove && (isHarvestMoveTicked || isFixedTicked);
  /** What to do with one move: "-" leaves it as it is. */
  const moveAnswer = (move: { id?: string; isFixed?: boolean; stays: boolean }) =>
    move.stays || !(fix === "void" && move.isFixed ? isFixedTicked : isHarvestMoveTicked) ? "-" : (move.id ?? "");
  const onlyMoves = (harvestMoveBlocker ? 1 : 0) + othersWithMove.length - othersMovable.length;
  // The harvest saved with a picked move, to change or undo along with it (T174). It starts ticked,
  // but not if that would turn its exact date into a guess, or undo a weighed one, which probably
  // did happen. Per event and fix, so a tick on one never goes along with the other.
  const moveHarvest =
    picked?.type === "moved" && (isDateFix || fix === "void")
      ? harvestSavedWithMove(events.toReversed(), picked)
      : undefined;
  const keepsExactDate =
    isDateFix && picked?.isEstimated === true && moveHarvest?.isEstimated === false;
  const keepsWeight = fix === "void" && moveHarvest?.weightGrams != null;
  const [moveHarvestTick, setMoveHarvestTick] = useState<{ key: string; isTicked: boolean }>();
  const takesMoveHarvest =
    moveHarvest !== undefined &&
    (moveHarvestTick?.key === alsoKey ? moveHarvestTick.isTicked : !keepsExactDate && !keepsWeight);
  // A watering can be changed or undone on every batch it's on (T283, T299). A change starts ticked, since it
  // was one mix, but an undo doesn't: one batch may have been skipped. A total only makes sense whole.
  const wateredOn = picked?.watering && (isDateFix || fix === "details" || fix === "void") ? picked.watering.batches : 0;
  const isTotal = fix === "details" && picked?.watering?.measuredAs === "total";
  const [wholeTick, setWholeTick] = useState<{ key: string; isTicked: boolean }>();
  const isWhole = wateredOn > 1 && (isTotal || (wholeTick?.key === alsoKey ? wholeTick.isTicked : fix !== "void"));
  // Batches listed but left out on the last save, for the message after it.
  const [leftOut, setLeftOut] = useState(0);
  // What was undone on them, since a voided event is no longer in the list after the save.
  const [undoneName, setUndoneName] = useState("");
  const pickedKey = [fix, picked?.id, fix === "zone" && (isTable ? `${rightTableId}${isSwap ? " swap" : ""}` : pickedZoneId)].join(" ");
  const [latest, save, pending] = useSaveAction(
    async (_prev: FixState, formData: FormData): Promise<FixState> => {
      const action = {
        date: fixEventDate,
        kind: fixStartKind,
        zone: fixMoveZone,
        weight: fixWeight,
        height: fixHeight,
        details: fixDetails,
        text: fixNoteText,
        tags: fixNoteTags,
        add: fixNoteText,
        void: voidEvent,
      }[fix];
      // Caught here, since an answer without `pickedFor` isn't shown.
      const result: FixState = await orNoAnswer(() => action(formData));
      // Stay open if there's more to say than that it worked.
      if (
        result.ok &&
        !result.startMovedTo &&
        !result.popChanged &&
        !result.batchesChanged &&
        !result.batchesUndone &&
        !result.batchesAdded &&
        !result.batchesFixed &&
        !result.hasLaterMove &&
        !result.wasSplit &&
        !result.harvest
      ) {
        onClose();
      }
      return { ...result, pickedFor: pickedKey };
    },
    initialState,
  );
  // An error or warning is only about what was picked then.
  const state = latest.ok || latest.pickedFor === pickedKey ? latest : initialState;

  if (state.ok && state.wasSplit) {
    return (
      <div className="mt-3 flex w-full flex-col gap-2 text-sm">
        <p className="text-green-700">
          Zone changed. The batches split from this one show it in their history, and their
          readings for those days follow it. Where they are now didn&apos;t change.
        </p>
        <button type="button" onClick={onClose} className="self-start underline">
          Close
        </button>
      </div>
    );
  }
  if (state.ok && (state.hasLaterMove || state.harvest)) {
    return (
      <div className="mt-3 flex w-full flex-col gap-2 text-sm">
        <p className="text-green-700">
          Zone changed.
          {state.hasLaterMove &&
            " The current zone didn't change because this batch has a later move."}
        </p>
        {state.harvest === "notHarvested" && (
          <p className="text-amber-700 dark:text-amber-500">
            That&apos;s where cut plants go, and this batch is still in flower. If it was cut that day, log
            the harvest with &quot;Log event&quot;.
          </p>
        )}
        {(state.harvest === "harvestKept" || state.harvest === "harvestKeptOnlyMove") && (
          <p className="text-amber-700 dark:text-amber-500">
            The harvest logged with this move still counts. If the batch wasn&apos;t cut, undo the
            harvest with &quot;Didn&apos;t happen&quot;
            {state.harvest === "harvestKept" && ", and leave the move unticked so the new zone stays"}.
          </p>
        )}
        <button type="button" onClick={onClose} className="self-start underline">
          Close
        </button>
      </div>
    );
  }
  if (state.ok && state.batchesAdded) {
    return (
      <div className="mt-3 flex w-full flex-col gap-2 text-sm">
        <p className="text-green-700">Added to the notes on {batchCount(state.batchesAdded)}.</p>
        {leftOut > 0 && (
          <p>
            {leftOut === 1 ? "1 other batch" : `${leftOut} other batches`} with the same event on the
            same day {leftOut === 1 ? "was" : "were"} left alone.
          </p>
        )}
        <button type="button" onClick={onClose} className="self-start underline">
          Close
        </button>
      </div>
    );
  }
  if (state.ok && state.batchesFixed) {
    return (
      <div className="mt-3 flex w-full flex-col gap-2 text-sm">
        <p className="text-green-700">
          {fix === "details" ? "Watering changed on" : fix === "void" ? "Note removed from" : fix === "tags" ? "Tags changed on" : "Notes changed on"}{" "}
          {batchCount(state.batchesFixed)}.
        </p>
        {leftOut > 0 && <p>{leftOut === 1 ? "1 other batch was" : `${leftOut} other batches were`} left alone.</p>}
        <button type="button" onClick={onClose} className="self-start underline">
          Close
        </button>
      </div>
    );
  }
  if (state.ok && state.batchesUndone) {
    return (
      <div className="mt-3 flex w-full flex-col gap-2 text-sm">
        <p className="text-green-700">
          {undoneName} no longer counts on {batchCount(state.batchesUndone)}.
        </p>
        {leftOut > 0 && (
          <p>
            {leftOut === 1 ? "1 other batch" : `${leftOut} other batches`} with the same event on the
            same day {leftOut === 1 ? "was" : "were"} left alone.
          </p>
        )}
        <button type="button" onClick={onClose} className="self-start underline">
          Close
        </button>
      </div>
    );
  }
  if (state.ok && state.batchesChanged) {
    const moved = state.withMovedStart ?? 0;
    return (
      <div className="mt-3 flex w-full flex-col gap-2 text-sm">
        <p className="text-green-700">
          {fix === "zone" ? "Zone" : "Date"} changed for {batchCount(state.batchesChanged)}.
        </p>
        {fix === "zone" && (state.splitOriginals ?? 0) > 0 && (
          <p>
            {state.splitOriginals === 1
              ? "1 of them was split, so where the batches split from it are now didn't change."
              : `${state.splitOriginals} of them were split, so where the batches split from them are now didn't change.`}
          </p>
        )}
        {fix === "zone" && (state.movedAgain ?? 0) > 0 && (
          <p>
            {state.movedAgain === 1
              ? "1 of them has moved again since, so its current zone didn't change."
              : `${state.movedAgain} of them have moved again since, so their current zone didn't change.`}
          </p>
        )}
        {fix === "zone" && (state.stillInFlower ?? 0) > 0 && (
          <p className="text-amber-700 dark:text-amber-500">
            That&apos;s where cut plants go, and{" "}
            {state.stillInFlower === 1
              ? "1 of them is still in flower. If it was cut that day, log its harvest."
              : `${state.stillInFlower} of them are still in flower. If they were cut that day, log their harvest.`}
          </p>
        )}
        {fix === "zone" && (state.harvestsKept ?? 0) > 0 && (
          <p className="text-amber-700 dark:text-amber-500">
            {state.harvestsKept === 1
              ? "1 of them has a harvest logged with this move, and it still counts. If it wasn't cut"
              : `${state.harvestsKept} of them have a harvest logged with this move, and it still counts. If they weren't cut`}
            , undo the harvest with &quot;Didn&apos;t happen&quot;, and leave the move unticked so
            the new zone stays.
          </p>
        )}
        {fix === "zone" && leftOut > 0 && (
          <p>
            {leftOut === 1 ? "1 batch" : `${leftOut} batches`} moved there that day kept{" "}
            {leftOut === 1 ? "its" : "their"} zone.
          </p>
        )}
        {fix !== "zone" && leftOut > 0 && (
          <p>
            {leftOut === 1 ? "1 batch" : `${leftOut} batches`} with the same event on or near that day
            kept {leftOut === 1 ? "its" : "their"} date.
          </p>
        )}
        {moved > 0 && (
          <p className="text-amber-700 dark:text-amber-500">
            The start date was only a guess for {moved === 1 ? "1 of them" : `${moved} of them`}, so
            it moved back to fit. It&apos;s still tagged as estimated.
          </p>
        )}
        <button type="button" onClick={onClose} className="self-start underline">
          Close
        </button>
      </div>
    );
  }
  if (state.ok && (state.startMovedTo || state.popChanged)) {
    return (
      <div className="mt-3 flex w-full flex-col gap-2 text-sm">
        <p className="text-green-700">
          {state.popChanged
            ? `Sown date changed for ${state.popChanged} ${state.popChanged === 1 ? "batch" : "batches"}.`
            : "Date changed."}
        </p>
        {state.startMovedTo && <MovedStartNote movedTo={state.startMovedTo} />}
        <button type="button" onClick={onClose} className="self-start underline">
          Close
        </button>
      </div>
    );
  }

  const allZones = rooms.flatMap((room) =>
    room.tables.flatMap((table) =>
      table.zones.map((z) => ({
        id: z.id,
        roomId: room.id,
        name: zoneName(room.name, table.name, z.label),
      })),
    ),
  );

  function explanation() {
    if (toFix && isMulti) {
      const what = fix === "void" ? "The notes stay saved under \"Show fixes\" and can't be brought back, only logged again." : "The version before stays under \"Show fixes\" on each batch's page.";
      return `${what} If it doesn't work for one of them, none change.`;
    }
    if (fix === "zone") {
      const along = isSplit
        ? " The batches split from this one show the new zone in their history; where they are now doesn't change."
        : "";
      return `The old move stays saved but no longer counts. The same move is logged with the right zone, and keeps its date and notes.${along}`;
    }
    if (fix === "kind") {
      if (picked && isHarvest(picked.type)) {
        return `It was saved as ${picked.type === "frozen" ? "fresh frozen, and becomes a harvest to dry" : "a harvest to dry, and becomes fresh frozen"}. The date and weight stay. What it said before stays under "Show fixes".`;
      }
      return picked
        ? `It was saved as ${picked.type === "sown" ? "grown from seed, and becomes a clone" : "a clone, and becomes grown from seed"}. The date and everything after it stay, and the days are counted again. What it said before stays under "Show fixes".`
        : "Pick the start or a harvest above.";
    }
    if (fix === "tags") {
      const along = isSplit ? " The batches split from this one show the new tags too." : "";
      return `The note is logged again with the right tags, and keeps its text, date and place. Untick them all to take them off. The tags from before stay under "Show fixes" on the batch's page.${along}`;
    }
    if (fix === "text" && isNote) {
      return `The old text stays saved under "Show fixes" on the batch's page. The note is logged again with the right text, and keeps its date and place.`;
    }
    if (fix === "text") {
      const along = isSplit ? " The batches split from this one show the new notes too." : "";
      return `The old notes stay saved under "Show fixes" on the batch's page. The event is logged again with the right notes, and keeps its date, place, zone and weight. Leave them empty to take them off.${along}`;
    }
    if (fix === "add" && isMulti) {
      const splitOnes = alsoTicked.some((e) => e.splitInto) || isSplit;
      return `Goes under each batch's own notes, which stay as they are. If it doesn't fit on one of them, none change.${splitOnes ? " Batches split from them show it too." : ""}`;
    }
    if (fix === "add") {
      const along = isSplit ? " The batches split from this one show it too." : "";
      return `Goes under ${isNote ? "the note's text" : "the notes"}, which stay as they are, and keeps the date, zone and weight. The timeline says it was added to, and the version before stays under "Show fixes".${along}`;
    }
    if (isWhole && fix === "void") {
      return `The watering stays saved but no longer counts on any of the ${wateredOn} batches. This can't be undone, but you can log it again.`;
    }
    if (isWhole && isDateFix) {
      return `All ${wateredOn} batches get the new date, also one whose date was fixed before. What it said before stays under "Show fixes" on each batch's page. If the date doesn't work for one of them, none change.`;
    }
    if (isWhole) {
      return `Everything here, the EC, pH and runoff too, changes on all ${wateredOn} batches. What it said before stays under "Show fixes" on each batch's page. The date and notes stay.`;
    }
    if (fix === "details") {
      return "What it said before stays saved but no longer counts. The same event is logged with the right choice or number, and keeps its date and notes.";
    }
    if (fix === "height") {
      return "The old height stays saved but no longer counts. The same event is logged with the right height, and keeps its date and notes.";
    }
    if (fix === "weight") {
      return "The old event stays saved but no longer counts. The same event is logged with the right weight, and keeps its date and notes. Leave the weight empty to take it off.";
    }
    if (fix === "void" && isNote) {
      return `The note stays saved under "Show fixes" on the batch's page. This can't be undone, but you can log it again${isSplit ? " on the new batches" : ""}.`;
    }
    if (fix === "void" && isMulti) {
      const weights =
        weighedTicked > 0
          ? ` ${weighedTicked === 1 ? "1 ticked batch has a weight, which" : `${weighedTicked} ticked batches have a weight, which`} no longer counts either.`
          : "";
      return `The events stay saved but no longer count, and each batch goes back to how it was before.${weights}${takesHarvestMoves ? " So do the moves saved with the harvest." : " Moves stay as they are."} This can't be undone, but you can log the event again. If it doesn't work for one batch, none change.`;
    }
    if (fix === "void" && picked?.weightGrams != null) {
      return `The event and its weight, ${formatGrams(picked.weightGrams)}, stay saved but no longer count. This can't be undone, but you can log the event again.`;
    }
    if (fix === "void" && takesMoveHarvest) {
      const weight =
        moveHarvest.weightGrams != null
          ? `, and neither does the harvest's weight, ${formatGrams(moveHarvest.weightGrams)}`
          : "";
      return `The move and the harvest stay saved but no longer count${weight}. This can't be undone, but you can log them again.`;
    }
    if (fix === "void") {
      return isSplit
        ? "The event stays saved but no longer counts. This can't be undone. If it happened after the split, log it on the new batches."
        : "The event stays saved but no longer counts. This can't be undone, but you can log the event again.";
    }
    if (isMulti) {
      const splitOnes = alsoTicked.some((e) => e.splitInto) || isSplit;
      return `The old events stay saved but no longer count. Each ticked batch gets the same event on the right date and keeps its notes, as if it was fixed on its own. If the date doesn't work for one of them, none change.${splitOnes ? " Batches split from them follow the new date." : ""}`;
    }
    if (isPopFix) {
      return "The old events stay saved but no longer count. Each batch gets its sown event on the right date, along with its first move if that came right after it on the same day.";
    }
    if (picked && isStart(picked.type)) {
      return "The old event stays saved but no longer counts. The same event is logged on the right date, along with the batch's first move if that came right after it on the same day.";
    }
    if (takesMoveHarvest) {
      return "The old move and harvest stay saved but no longer count. Both are logged on the right date, and keep their notes and weight. If the new date is a guess, both are tagged as estimated.";
    }
    const withMove = takesMove
      ? " The batch's move has no date of its own, so it goes along, unless that would put it on the other side of another move."
      : "";
    return `The old event stays saved but no longer counts. The same event is logged on the right date.${withMove}`;
  }

  function buttonText() {
    if (fix === "void" && isNote) return pending ? "Removing…" : isMulti ? `Remove note from ${alsoTicked.length + 1} batches` : "Remove note";
    if (isWhole && !pending && !state.warning) return fix === "void" ? `Undo it on ${wateredOn} batches` : isDateFix ? `Change date for ${wateredOn} batches` : `Change it on ${wateredOn} batches`;
    if (fix === "void" && picked && isMulti && !pending) {
      return `Undo ${EVENT_NAMES[picked.type]} on ${alsoTicked.length + 1} batches`;
    }
    if (fix === "void") {
      return pending ? "Voiding…" : takesMoveHarvest ? "Void both events" : "Void event";
    }
    if (pending) return "Saving…";
    if (state.warning) return "Change anyway";
    if (fix === "zone") return isMulti ? `Change zone for ${alsoTicked.length + 1} batches` : "Change zone";
    if (fix === "kind" && picked && isHarvest(picked.type)) return picked.type === "frozen" ? "It was cut to dry" : "It was fresh frozen";
    if (fix === "kind") return picked?.type === "sown" ? "It was a clone" : "It was from seed";
    if (fix === "weight") return "Change weight";
    if (fix === "height") return "Change height";
    if (fix === "details") return "Change it";
    if (fix === "tags") return isMulti ? `Change tags on ${alsoTicked.length + 1} batches` : "Change tags";
    if (fix === "text" && isMulti) return `Change notes on ${alsoTicked.length + 1} batches`;
    if (fix === "text") return isNote || !picked ? "Change text" : "Change notes";
    if (fix === "add" && isMulti) return `Add to notes on ${alsoTicked.length + 1} batches`;
    if (fix === "add") return isNote ? "Add to note" : "Add to notes";
    if (isMulti) return `Change date for ${alsoTicked.length + 1} batches`;
    return isPopFix ? `Change date for ${wholePop.count} batches` : "Change date";
  }

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("batchId", batchId);
        formData.set("timeZone", deviceTimeZone());
        // Sends back the warning that was on screen, so a different one still gets shown.
        formData.set("acceptedWarning", state.warning ?? "");
        const notListed = toUndo
          ? toUndo.split + toUndo.movedOn + toUndo.archived
          : (sameDay?.staying.length ?? 0);
        // Sent only for what's on screen, so ticks from another fix never go along.
        setLeftOut(isAlso ? alsoListed.length - alsoTicked.length + notListed : 0);
        setUndoneName(picked ? (picked.title ?? picked.taskName ?? EVENT_NAMES[picked.type]) : "");
        startTransition(() => save(formData));
      }}
      className="mt-3 flex w-full flex-col gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800"
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Which event was a mistake?</legend>
        {events.map((event) => {
          const blocker = blockerOf(event);
          return (
            <label key={event.id} className="flex items-start gap-2 py-3 text-sm">
              <input
                type="radio"
                name="eventId"
                value={event.id}
                required
                checked={picked?.id === event.id}
                onChange={() => {
                  setPickedId(event.id);
                  setPickedZoneId("");
                  setRightTableId("");
                  setTyped(undefined);
                }}
                disabled={blocker !== undefined}
              />
              <span className={blocker ? "text-zinc-500" : undefined}>
                {event.title ?? event.taskName ?? EVENT_NAMES[event.type]}
                {event.zoneName && ` to ${event.zoneName}`}
                {event.lossCount !== null &&
                  ` of ${event.lossCount} ${event.lossCount === 1 ? "plant" : "plants"}`}
                {/* A title says its weight itself (T88, T81). */}
                {!event.title && event.weightGrams !== null && `, ${formatGrams(event.weightGrams)}`}
                {event.heightCm !== null && `, ${formatHeight(event.heightCm)}`}
                {event.weighedAs && ` (${WEIGHED_AS_NAMES[event.weighedAs].toLowerCase()})`}
                {" · "}
                {formatDay(event.occurredAt)}
                {event.isEstimated && <EstimatedTag />}
                {event.notes && (
                  <span className="block whitespace-pre-wrap text-zinc-500">{event.notes}</span>
                )}
                {event.tagIds && (
                  <span className="block text-zinc-500">
                    Tags: {tagNames(event.tagIds, tagNameById).join(", ")}
                  </span>
                )}
                {blocker && <span className="block text-xs">{blocker}</span>}
              </span>
            </label>
          );
        })}
      </fieldset>
      {splitFrom && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          To fix an event from before the split, open <BatchLink {...splitFrom} />.
        </p>
      )}

      {isArchived && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          This batch is archived, so only its notes, weights and what was noticed or measured can be
          fixed. Unarchive it to fix anything else. For a wet or dry weight, pick
          Wrong weight. For any other weight, a smoke review, or how dry was judged, pick Wrong choice or number.
        </p>
      )}

      <fieldset>
        <legend className="mb-2 text-sm font-medium">What was wrong?</legend>
        {/* Boxes that look like buttons, so they're clearly something to tap (T209). */}
        <div className="flex flex-wrap gap-2">
          {FIXES.filter(
            ([value]) =>
              (!isArchived || value !== "zone") &&
              (value !== "tags" || events.some((e) => e.type === "note")) &&
              (value !== "kind" || (!isSplit && events.some((e) => !fixBlocker("kind", e)))) &&
              (value !== "height" || events.some((e) => e.type === "height")) &&
              (value !== "details" || events.some((e) => !fixBlocker("details", e))),
          ).map(([value, label]) => (
            <label key={value} className={fixChoiceClass}>
              <input
                type="radio"
                name="fix"
                checked={fix === value}
                onChange={() => {
                  setFix(value);
                  // The zone picker and the text box start over too.
                  setPickedZoneId("");
                  setTyped(undefined);
                }}
              />
              {value === "void" && isNote
                ? "Remove note"
                : value === "text" && picked && !isNote
                  ? "Wrong notes"
                  : value === "add" && isNote
                    ? "Add to note"
                    : label}
            </label>
          ))}
        </div>
      </fieldset>

      {isDateFix && (
        <StepDateField
          // Starts over on a guess, so a guess isn't saved as an exact date by accident.
          key={picked?.isEstimated ? "guess" : "exact"}
          field="right"
          label="Right date"
          startsAs={picked?.isEstimated ? "ago" : "date"}
          startsStage={(day) =>
            stageStart &&
            picked?.id === stageStart.eventId &&
            stillStartsStage(stageStart, day, deviceTimeZone())
              ? picked.type
              : undefined
          }
        />
      )}

      {fix === "zone" && picked && wrongTable && rightTables.length > 0 && (
        <label className="flex items-start gap-2 py-3 text-sm">
          <input
            type="checkbox"
            checked={isTable}
            onChange={(e) => {
              setTableFor(e.target.checked ? picked.id : undefined);
              // Every batch that went there that day, but not one whose zone was fixed: that's right now.
              setAlsoFor(e.target.checked ? `${fix} ${picked.id} table` : undefined);
              const wrong = new Set(wrongTable.zones.map((z) => z.id));
              setUntickedIds(new Set(moveEvents.filter((m) => m.isZoneFixed && wrong.has(m.zoneId)).map((m) => m.eventId)));
            }}
          />
          <span>
            The whole table is wrong
            <span className="block text-zinc-600 dark:text-zinc-400">
              Moves every batch that went to {wrongTable.name} that day to the same spot on another table.
            </span>
          </span>
        </label>
      )}

      {fix === "zone" && picked && isTable && (
        <>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Right table</span>
            <select
              name="tableId"
              required
              value={rightTableId}
              onChange={(e) => {
                setRightTableId(e.target.value);
                setIsSwap(false);
              }}
              className={inputClass}
            >
              <option value="">Pick a table</option>
              {rightTables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          {rightTable && onRightTable > 0 && (
            <label className="flex items-start gap-2 py-3 text-sm">
              <input
                type="checkbox"
                name="swap"
                checked={isSwap}
                onChange={(e) => {
                  setIsSwap(e.target.checked);
                  if (!e.target.checked) return;
                  setAlsoFor(alsoKey);
                  // One already fixed onto the right table belongs there.
                  const back = new Set(rightTable.zones.map((z) => z.id));
                  const fixed = moveEvents.filter((m) => m.isZoneFixed && back.has(m.zoneId)).map((m) => m.eventId);
                  setUntickedIds((prev) => tickedWith(prev, fixed, true));
                }}
              />
              <span>
                The two tables were mixed up
                <span className="block text-zinc-600 dark:text-zinc-400">
                  Also puts the {batchCount(onRightTable)} that went to {rightTable.name} that day on {wrongTable.name}, each in the same spot.
                </span>
              </span>
            </label>
          )}
          {rightTable && picked.zoneId && <p className="text-sm">This batch: {tableStep(picked.zoneId)}</p>}
        </>
      )}

      {fix === "zone" && picked && !isTable && (
        <>
          <ZonePick
            // Starts over in the room of the move that's picked.
            key={picked.id}
            label="Right zone"
            // It corrects the past, so what's there now would only mislead.
            showsUse={false}
            name="zoneId"
            rooms={rooms}
            value={pickedZoneId}
            startRoomId={allZones.find((z) => z.id === picked.zoneId)?.roomId}
            onPick={setPickedZoneId}
          />
          {allZones.some((z) => z.id === pickedZoneId) && (
            <p className="text-sm">
              {picked.zoneName} to {allZones.find((z) => z.id === pickedZoneId)?.name}
            </p>
          )}
        </>
      )}

      {fix === "weight" && picked && isWeightType(picked.type) && (
        <WeightInput
          // Starts over with the weight of the event that's picked.
          key={picked.id}
          type={picked.type}
          defaultValue={picked.weightGrams === null ? "" : String(picked.weightGrams)}
          defaultWeighedAs={picked.weighedAs}
        />
      )}

      {/* Starts over with the height of the event that's picked. */}
      {fix === "height" && picked && picked.heightCm !== null && (
        <HeightInput key={picked.id} defaultValue={String(toInches(picked.heightCm))} />
      )}

      {/* Starts over with what the event that's picked says. */}
      {fix === "details" && picked && (picked.watering
        ? <WaterFields key={picked.id} recipes={recipes} saved={picked.watering} />
        : <DetailsInput key={picked.id} event={picked} />)}

      {fix === "text" && picked && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">{isNote ? "Right text" : "Right notes"}</span>
          <textarea
            // Starts over with the text of the event that's picked, without how its date was guessed.
            key={picked.id}
            name="text"
            rows={3}
            // A note is only its text. Other events' notes can be taken off (T163).
            required={isNote}
            maxLength={MAX_NOTES_LENGTH}
            defaultValue={splitNotes(picked).own ?? ""}
            onChange={(e) => setTyped({ for: picked.id, text: e.target.value })}
            className={inputClass}
          />
        </label>
      )}

      {/* Starts over with the tags of the note that's picked. */}
      {fix === "tags" && picked && <TagPicker key={picked.id} had={picked.tagIds} />}

      {fix === "add" && picked && (
        <>
          <input type="hidden" name="mode" value="add" />
          {splitNotes(picked).own && (
            <div className="flex flex-col gap-1 text-sm">
              <span className="font-medium">{isNote ? "The note now" : isMulti ? "This batch's notes now" : "The notes now"}</span>
              <p className="whitespace-pre-line text-zinc-600 dark:text-zinc-400">
                {splitNotes(picked).own}
              </p>
            </div>
          )}
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Add</span>
            <textarea
              // Starts with today's date, since the event's date is what the timeline shows: a
              // follow-up from days later shouldn't read as written that day. It can be changed.
              key={picked.id}
              name="text"
              rows={3}
              required
              maxLength={MAX_NOTES_LENGTH}
              defaultValue={`${shortDay(new Date())}: `}
              className={inputClass}
            />
          </label>
        </>
      )}

      {wholePop && (
        <div className="flex flex-col gap-1 text-sm">
          <label className="flex items-start gap-2 py-3">
            <input
              type="checkbox"
              name="wholePop"
              checked={isPopTicked}
              onChange={(e) => setIsPopTicked(e.target.checked)}
            />
            <span>
              Change {wholePop.staying > 0 ? `${wholePop.count} of the` : "all"} {wholePop.total}{" "}
              batches from this seed pop
              {wholePop.range && ` (#${wholePop.range.first} to #${wholePop.range.last})`}
            </span>
          </label>
          {isPopFix && wholePop.staying > 0 && (
            <p className="text-zinc-600 dark:text-zinc-400">
              {wholePop.staying === 1
                ? "1 batch has an exact sown date of its own and stays as it is."
                : `${wholePop.staying} batches have an exact sown date of their own and stay as they are.`}
            </p>
          )}
          {isPopFix && wholePop.otherGuesses > 0 && (
            <p className="text-zinc-600 dark:text-zinc-400">
              Includes {wholePop.otherGuesses} with a guessed sown date on another day.
            </p>
          )}
        </div>
      )}

      {wateredOn > 1 && (
        <div className="text-sm">
          {isTotal ? (
            <p>The amount is for all {wateredOn} batches together, so it changes on all of them.</p>
          ) : (
            <label className="flex items-start gap-2 py-3">
              <input type="checkbox" checked={isWhole} onChange={(e) => setWholeTick({ key: alsoKey, isTicked: e.target.checked })} />
              <span>
                Also {fix === "void" ? "undo it" : isDateFix ? "change the date" : "change it"} on the {wateredOn === 2 ? "other batch" : `${wateredOn - 1} other batches`} in this watering
              </span>
            </label>
          )}
          {isWhole && <input type="hidden" name="wholeWatering" value={wateredOn} />}
        </div>
      )}

      {alsoListed.length > 0 && picked && (
        <div className="flex flex-col gap-3 text-sm">
          <label className="flex items-start gap-2 py-3">
            <input
              type="checkbox"
              checked={isAlso}
              onChange={(e) => {
                setAlsoFor(e.target.checked ? alsoKey : undefined);
                // A weighed one probably did happen, so it's only undone if it's ticked by hand.
                const weighed = toUndo?.listed.filter((o) => o.weightGrams !== null) ?? [];
                // A move saved at another time wasn't part of the same save, so it starts unticked.
                const apart = alsoListed.filter((o) => o.isApart || o.isNearby || (isTable && o.isZoneFixed) || (o.isArchived && !isArchived));
                setUntickedIds(new Set([...weighed, ...apart].map((o) => o.eventId)));
              }}
            />
            <span>
              {toFix
                ? `Also ${change ? "change it on other batches with the same line" : fix === "tags" ? "change the tags of the same note on other batches" : "remove the same note from other batches"} on ${formatDay(picked.occurredAt)} (${alsoListed.length})`
                : isTable
                ? `Also change other batches moved to ${wrongTable.name}${isSwap && rightTable ? ` or ${rightTable.name}` : ""} on ${formatDay(picked.occurredAt)} (${alsoListed.length})`
                : sameMoves
                ? `Also change other batches moved to ${picked.zoneName ?? "this zone"} on ${formatDay(picked.occurredAt)} (${alsoListed.length})`
                : `Also ${toUndo ? "undo it on" : toAdd ? "add it to" : "change"} other batches with ${EVENT_NAMES[picked.type]} on ${sameDay?.nearby.length ? "or near " : ""}${formatDay(picked.occurredAt)} (${sameDay?.nearby.length ? `${sameDay.goesAlong.length} that day, ${sameDay.nearby.length} nearby` : alsoListed.length})`}
            </span>
          </label>
          {isAlso && (
            <>
              {change && (
                <div className="flex flex-col gap-1">
                  <p>On those, only this changes:</p>
                  <p className="whitespace-pre-line text-zinc-600 line-through dark:text-zinc-400">{change.from.join("\n")}</p>
                  <p className="whitespace-pre-line">{change.to.join("\n") || "Taken off"}</p>
                </div>
              )}
              <BatchChecklist
                items={alsoListed.map((e) => ({
                  value: e.eventId,
                  zoneId: e.zoneId,
                  content: (
                    <>
                      {e.name} <span className="text-zinc-500">{e.label}</span>
                      {e.splitInto && (
                        <span className="text-zinc-500"> (split into {e.splitInto})</span>
                      )}
                      {toUndo && e.weightGrams !== null && (
                        <span className="text-zinc-500"> · {formatGrams(e.weightGrams)}</span>
                      )}
                      {e.isApart && e.occurredAt && (
                        <span className="text-zinc-500">
                          {" "}
                          · moved at{" "}
                          {formatTime(e.occurredAt)}
                        </span>
                      )}
                      {e.step && <span className="text-zinc-500"> · {e.step}</span>}
                      {(toAdd || toFix) && e.stage && <span className="text-zinc-500"> · {e.stage}</span>}
                      {e.hasLaterMove && <span className="text-zinc-500"> · moved again since</span>}
                      {e.isNearby && e.occurredAt && (
                        <span className="text-zinc-500"> · {formatDay(e.occurredAt)}</span>
                      )}
                      {e.isEstimated && <EstimatedTag />}
                    </>
                  ),
                }))}
                rooms={rooms}
                name="alsoEventId"
                ticksRooms
                // Open, so what changes along is in sight, and the unticked ones can be ticked.
                startsOpen
                // Every listed one starts ticked, so only the unticked ones are kept.
                ticked={new Set(alsoTicked.map((e) => e.eventId))}
                onTick={(ids, isTicked) =>
                  setUntickedIds((prev) => tickedWith(prev, ids, !isTicked))
                }
              />
              {toFix && alsoTicked.some((e) => e.splitInto) && (
                <p className="text-zinc-600 dark:text-zinc-400">
                  Batches split from a ticked one show the change too.
                </p>
              )}
              {toUndo && alsoListed.some((e) => e.weightGrams !== null) && (
                <p className="text-zinc-600 dark:text-zinc-400">
                  Batches that were weighed start unticked, since that one probably did happen.
                  {alsoTicked.length === 0 && " None are ticked, so only this batch is undone."}
                </p>
              )}
              {toUndo && toUndo.movedOn > 0 && (
                <p className="text-zinc-600 dark:text-zinc-400">
                  {toUndo.movedOn === 1
                    ? "1 batch has a later stage and isn't listed. Undo that stage first."
                    : `${toUndo.movedOn} batches have a later stage and aren't listed. Undo that stage first.`}
                </p>
              )}
              {toUndo && toUndo.split > 0 && (
                <p className="text-zinc-600 dark:text-zinc-400">
                  {toUndo.split === 1
                    ? "1 batch that was split isn't listed, since the batches split from it would change too. Undo it there by itself."
                    : `${toUndo.split} batches that were split aren't listed, since the batches split from them would change too. Undo them there one by one.`}
                </p>
              )}
              {isTable && tableMoves?.listed.some((e) => e.isZoneFixed) && (
                <p className="text-zinc-600 dark:text-zinc-400">
                  Batches whose zone was fixed already start unticked.
                </p>
              )}
              {sameMoves && alsoListed.some((e) => e.isApart) && (
                <p className="text-zinc-600 dark:text-zinc-400">
                  Batches moved there at another time that day may not have been part of the same
                  save, so they start unticked. Tick them if they were.
                </p>
              )}
              {sameDay && sameDay.nearby.length > 0 && (
                <p className="text-zinc-600 dark:text-zinc-400">
                  Batches with it on a day close to this one start unticked. Tick the ones that should
                  be on the same day: every ticked batch gets the one new date.
                </p>
              )}
              {sameDay && sameDay.nearbyStaying > 0 && (
                <p className="text-zinc-600 dark:text-zinc-400">
                  {sameDay.nearbyStaying === 1
                    ? "1 batch on a nearby day has an exact date of its own and stays as it is, since this one's is only a guess."
                    : `${sameDay.nearbyStaying} batches on nearby days have an exact date of their own and stay as they are, since this one's is only a guess.`}
                </p>
              )}
              {sameDay && sameDay.staying.length > 0 && (
                <p className="text-zinc-600 dark:text-zinc-400">
                  {sameDay.staying.length === 1
                    ? "1 batch has an exact date of its own and stays as it is, since this one's is only a guess."
                    : `${sameDay.staying.length} batches have an exact date of their own and stay as they are, since this one's is only a guess.`}
                </p>
              )}
              {archivedCount > 0 && (
                <p className="text-zinc-600 dark:text-zinc-400">
                  {archivedCount === 1
                      ? "1 archived batch with this event isn't listed. Unarchive it first, under Archived batches on the Batches page, to change it too."
                      : `${archivedCount} archived batches with this event aren't listed. Unarchive them first, under Archived batches on the Batches page, to change them too.`}
                </p>
              )}
            </>
          )}
        </div>
      )}

      {offersHarvestMove && picked && (
        <div className="flex flex-col gap-1 text-sm">
          <label className="flex items-start gap-2 py-3">
            <input
              type="checkbox"
              checked={isHarvestMoveTicked}
              disabled={!canTakeMoves}
              onChange={(e) => setHarvestMoveTick({ key: alsoKey, isTicked: e.target.checked })}
            />
            <span>
              {fix === "void" ? "Also undo" : "Also give the new date to"}{" "}
              {harvestMove
                ? `the move to ${harvestMove.zoneName ?? "its zone"}, saved with the harvest`
                : "the move saved with the harvest"}
              {othersWithMove.length > 0 &&
                `${harvestMove ? ", and on" : " on"} ${othersWithMove.length === 1 ? "1 other batch that has one" : `${othersWithMove.length} other batches that have one`}`}
            </span>
          </label>
          {fixedZones > 0 && (
            <label className="flex items-start gap-2 py-3">
              <input type="checkbox" checked={isFixedTicked} onChange={(e) => setFixedTick(e.target.checked ? alsoKey : undefined)} />
              <span>
                {movableCount === 1
                  ? "Undo it even though its zone was fixed"
                  : `Also undo the ${fixedZones === 1 ? "1 move whose zone was" : `${fixedZones} moves whose zones were`} fixed`}
                <span className="block text-amber-700 dark:text-amber-500">
                  Leave this unticked to keep the right {fixedZones === 1 ? "zone" : "zones"}.
                </span>
              </span>
            </label>
          )}
          {onlyMoves > 0 && (
            <p className="text-zinc-600 dark:text-zinc-400">
              {onlyMoves === 1
                ? "1 of these moves is its batch's only move, so it stays."
                : `${onlyMoves} of these moves are their batch's only move, so they stay.`}
            </p>
          )}
          {takesHarvestMoves && (
            <>
              <input type="hidden" name="withHarvestMoves" value="on" />
              <input
                type="hidden"
                name="harvestMove"
                value={`${picked.id}:${moveAnswer({ id: harvestMove?.id, isFixed: harvestMove?.isZoneFixed, stays: harvestMoveBlocker !== undefined })}`}
              />
              {alsoTicked.map((e) => (
                <input
                  key={e.eventId}
                  type="hidden"
                  name="harvestMove"
                  value={`${e.eventId}:${moveAnswer({ id: e.harvestMoveId, isFixed: e.isHarvestMoveZoneFixed, stays: keepsOnlyMove(e) })}`}
                />
              ))}
            </>
          )}
        </div>
      )}

      {moveHarvest && (
        <div className="flex flex-col gap-1 text-sm">
          <label className="flex items-start gap-2 py-3">
            <input
              type="checkbox"
              checked={takesMoveHarvest}
              onChange={(e) => setMoveHarvestTick({ key: alsoKey, isTicked: e.target.checked })}
            />
            <span>
              {fix === "void" ? "Also undo" : "Also change"} the harvest on{" "}
              {formatDay(moveHarvest.occurredAt)}
              {moveHarvest.weightGrams !== null && `, ${formatGrams(moveHarvest.weightGrams)}`},
              logged with this move
            </span>
          </label>
          {keepsExactDate && (
            <p className="text-zinc-600 dark:text-zinc-400">
              The harvest has an exact date and this move&apos;s is only a guess, so it starts
              unticked.
            </p>
          )}
          {keepsWeight && (
            <p className="text-zinc-600 dark:text-zinc-400">
              The harvest was weighed, so it probably did happen. It starts unticked.
            </p>
          )}
          <p className="text-zinc-600 dark:text-zinc-400">
            For several batches at once, pick the harvest instead.
          </p>
          {takesMoveHarvest && <input type="hidden" name="moveHarvest" value={moveHarvest.id} />}
        </div>
      )}

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Reason (optional)</span>
        <textarea name="notes" rows={2} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
      </label>

      <p className="text-sm text-zinc-600 dark:text-zinc-400">{explanation()}</p>
      {state.error && !pending && (isPopFix || isMulti || isTable || isWhole || !state.blocked) && (
        <div className="flex flex-col gap-1 text-sm text-red-600">
          <p>{state.error}</p>
          {[...new Set(state.blocked?.map((b) => b.reason))].map((reason) => (
            <p key={reason}>
              {reason}{" "}
              <BatchNames batches={(state.blocked ?? []).filter((b) => b.reason === reason)} />
            </p>
          ))}
          {state.blocked && (
            <p>
              {fix === "date" ? "Fix the dates on those first" : "Sort those out first"}
              {state.blocked.some((b) => b.id === batchId)
                ? "."
                : isMulti
                  ? ", or untick them."
                : isWhole
                  ? ", or untick the other batches to change only this one."
                  : ", or untick the seed pop to change only this batch."}
            </p>
          )}
        </div>
      )}
      {state.warning && !pending && (
        <p className="text-sm text-amber-700 dark:text-amber-500">
          {state.warning} Check the {isDateFix ? "date" : "zone"}, or change it anyway.
        </p>
      )}

      <TestDatabaseNote />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {buttonText()}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}

"use server";

import { BREEDING_EVENTS, breedingDateError, breedingVoidError, crossError, insertBreeding, readBreeding, seedLotError } from "../breeding/save-breeding";
import { readTag } from "../phenos/pheno-details";
import { copyPastRuns } from "../runs/past-runs";
import { readExtract, isExtract, EXTRACTS } from "./extracts";
import { isHarvestRoom } from "../../db/room-types";
import { FLOWER_ASPECTS } from "@/db/see-and-do";
import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { and, asc, eq, inArray, isNotNull, isNull, ne, notInArray, or, sql, TransactionRollbackError } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { CHANGED_SINCE, missingEventMessage } from "./stale-event";
import { lockPlants } from "@/app/plants/check-plants";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { isOrigin, type Origin } from "@/db/origins";
import type { RoomType } from "@/db/room-types";
import type { WeighedAs } from "@/db/weighed-as";
import {
  taskChecks,
  reservoirFills,
  readings,
  batches,
  DEFAULT_USER_ID,
  eventPlants,
  events,
  noteTags,
  phenos,
  photos,
  programChecks,
  programSteps,
  recipeProducts,
  recipes,
  rooms,
  runs,
  schedules,
  scheduleTasks,
  strains,
  tablePrograms,
  tables,
  waterings,
  zones,
} from "@/db/schema";
import { countStart, tickOf } from "../today/due-tasks";
import { checkTags, insertEventTags } from "../notes/save-tags";
import { isId, readTagIds, sameTags } from "../notes/tag-checks";
import { beforeStageError, flipCheck } from "../runs/run-checks";
import { endFeeding, feedingRows } from "@/app/reservoirs/feeding";
import { feedingNow } from "@/app/reservoirs/reservoirs";
import type { CheckState } from "@/app/today/actions";
import { newestRecipe } from "../programs/programs";
import { latestVersions, claimTurn, endPrograms, lastTurn, programsOn } from "../programs/turns";
import { perGallonText } from "../recipes/recipes";
import { READY_TAGS } from "@/db/note-tags";
import { amountOver, canWater, readWatering } from "./watering";
import { batchesIn, zoneError } from "../rooms/zone-check";
import { tableValues } from "../rooms/room-values";
import { tableName, zoneName } from "../rooms/zone-names";
import {
  MALE_ARCHIVE_NOTE,
  MOVED_BACK,
  NO_LONGER_MALE,
  UNDONE_WITH_HARVEST,
  UNDONE_WITH_MOVE,
  WENT_WITH_HARVEST,
  WENT_WITH_MOVE,
  WENT_WITH_STAGE,
  WENT_WITH_START,
} from "./app-reasons";
import { batchCount, plantTotal } from "./batch-count";
import { isUnknownStart } from "./day-counter";
import {
  isHarvest,
  archivedFixBlocker,
  batchStatus,
  canBeSplit,
  carriedOver,
  changesStage,
  dateFixBlocker,
  followedError,
  isObservation,
  isStart,
  observationName,
  voidBlocker,
  zoneFixBlocker,
} from "./batch-status";
import { dayIn, pickedTime } from "./event-time";
import { formatCalendarDay } from "./format-day";
import { loadBatches } from "./batch-data";
import {
  cutsOf,
  duplicateCut,
  duplicateExisting,
  duplicateQuestion,
  existingQuestion,
} from "./same-day-cuts";
import { firstEvents, stageOriginError } from "./first-events";
import {
  harvestSavedWithMove,
  isCurrentStage,
  keepsMoveOrder,
  knownDate,
  moveFollowsStart,
  moveAlong,
  moveOrderChange,
  moveOrderWarning,
  moveSavedWithHarvest,
  moveWithStart,
  readStepDate,
  readStepDates,
  isOnlyDayPrefix,
  splitNotes,
  startMovedBack,
  withGuess,
  withAddedText,
  withOwnText,
  type ExistingEvent,
  type KnownDate,
} from "./existing-steps";
import { isSameText, lineChange, withLineChange } from "./line-change";
import { MAX_NOTES_LENGTH, MAX_PLANT_COUNT } from "./limits";
import { flowerStep, strainChangedError } from "./flower-event";
import { formatHeight, heightClash, parseHeight, pistilsBlocker, sproutWarning } from "./growth";
import {
  beforeCutError,
  beforeHarvestError,
  DRY_WEIGHTS,
  heavierWarning,
  isAfterHarvest,
  isDryWeight,
  leftBehindError,
  passesWeightError,
  readDry,
} from "./dry";
import { onlyShown, readJar, readJars, renamedJar, strandedJarError, unfilledError, type JarFields } from "./jars";
import { readSmoke, sameReview } from "./smoke";
import { followable, readFixedDetails, readResponse, readSeen, rootId, type SeenFields } from "./follow-ups";
import {
  batchName,
  batchNames,
  followUpsOn,
  insertVoids,
  lockLines,
  readActiveEvents,
  readReplaces,
  replaceEvents,
  replaceInBatches,
  type ActiveEvent,
  type Replacement,
  type Transaction,
  lockPhenoBatches,
  lockStrainsOf,
  findSplit,
} from "./saved-events";
import { isOk, isSavedAlready, once } from "./save-once";
import { clonesOf, motherError } from "./mother-check";
import { copyHunts, openHunt, readHuntPick } from "../hunts/save-hunt";
import { insertBatches, insertBatchList } from "./new-batches";
import { phenoNumbering, popAdded, popNumbers, popPreview } from "./pop-numbers";
import { loadSownPhenos } from "./sown-phenos";
import {
  asksForHarvest,
  beforeFlowerError,
  harvestCheck,
  harvestKey,
  splitAsksForHarvest,
  unaskedHarvestError,
  zoneFixHarvest,
  type HarvestQuestion,
  type ZoneFixHarvest,
} from "./harvest";
import {
  daysApart,
  goesAlongNearby,
  groupedWarning,
  hasLaterStage,
  isSharedStep, takesSharedNotes,
  NEARBY_DAYS,
  takesNearby,
} from "./same-day";
import { goesAlong } from "./seed-pop";
import { isPhenoSex, type PhenoSex } from "@/db/pheno-sex";
import { lockSettings } from "../settings/load-settings";
import { numberList } from "../strains/pheno-range";
import {
  archiveQuestion,
  bringBackQuestion,
  readPhenosAsShown,
  sexQuestionKey,
  type SexBatch,
} from "../strains/pheno-sex";
import { EVENT_NAMES } from "./event-names";
import { byName } from "./short-list";
import { periodsOf } from "../today/past-tasks";
import { isLaterStep, isStep, orderWarning, stepBlocker, stepsFor } from "./stage-order";
import { formatGrams, isWeightType, parseWeight, readWeighedAs } from "./weights";
import { sameZoneWarning, zoneFixOutcome, zoneFixPlace } from "./zone-fix";

/** `strainChanged`: the form asked for a flip but the strain is an autoflower now, or the other way. */
export type CreateBatchState = {
  error?: string;
  ok?: boolean;
  strainChanged?: boolean;
  /** Not saved: a batch of this pheno cut that day is already in that zone (T181). */
  warning?: string;
  /** Not saved: the picked hunt would get a second strain (T305). Send this back as acceptedStrains to save anyway. */
  strainQuestion?: string;
};
export type PopSeedsState = {
  error?: string;
  added?: string;
  strainChanged?: boolean;
  /** Not saved: phenos were added or removed since the form opened, so the numbers would change. */
  phenosChanged?: boolean;
  /** Not saved: the picked hunt would get a second strain (T305). Send this back as acceptedStrains to save anyway. */
  strainQuestion?: string;
};
export type MoveBatchState = {
  error?: string;
  ok?: boolean;
  /** The move was backdated to before another move, so the current zone didn't change. */
  hasLaterMove?: boolean;
  /** The start was a guess and moved back to this time, to fit an earlier event. */
  startMovedTo?: Date;
  /** Not saved: it's still in flower and going into a drying room, so it asks about the harvest. */
  askHarvest?: HarvestQuestion;
};
export type MoveBatchesState = {
  error?: string;
  /** Not saved: a ticked batch was archived since the page loaded, so the list loads again. */
  isStale?: boolean;
  /** Not saved: some are still in flower and going into a drying room (T79). */
  askHarvest?: HarvestQuestion;
  /** Not moved, because their guessed start is later than the move. */
  needStartFix?: { id: string; name: string }[];
  /** Set once saved. */
  saved?: {
    moved: number;
    /** Harvested along with the move into a drying room. */
    harvested: number;
    /** The harvest was saved with a wet weight, which only works for one batch (T79). */
    isWeighed: boolean;
    /** The plants left now in the moved batches, like on the page, also for a backdated move. */
    plants: number;
    /** Already in that zone on that date, so nothing was saved for them. */
    skipped: number;
    /** Moved, but backdated to before another move, so their current zone didn't change. */
    withLaterMove: number;
    /** Their start was a guess and moved back to fit the move. */
    withMovedStart: number;
    /** When those starts moved back to. The same for all of them, since the move's date is. */
    startMovedTo?: Date;
  };
};
export type HarvestBatchesState = {
  error?: string;
  /** Set once saved. */
  saved?: {
    harvested: number;
    /** The plants left now in the harvested batches. */
    plants: number;
    /** Harvested already, maybe on another phone, so nothing was saved for them. */
    alreadyHarvested: number;
    /** They had lost every plant, so nothing was saved for them. */
    noPlants: number;
    /** The batches harvested now, so Move several can open with them ticked. */
    batchIds: string[];
  };
};
export type LogEventState = {
  error?: string;
  ok?: boolean;
  /** Not saved: the order looks wrong. Send this back as acceptedWarning to save anyway. */
  warning?: string;
  /** The event was backdated to before another stage event, so the stage didn't change. */
  hasLaterStage?: boolean;
  /** The start was a guess and moved back to this time, to fit an earlier event. */
  startMovedTo?: Date;
  /** Not saved: the batch was already weighed, maybe on another phone, so the page is out of date. */
  isStale?: boolean;
  /**
   * Not saved: the batch has a height that day that's far from this one (T25). Send "replace:<id>" as
   * heightAnswer if that one was wrong, or "keep:<id>" to have both.
   */
  heightClash?: {
    eventId: string;
    heightCm: number;
    /** It's from before the split, on the original, so it can't be replaced from here. */
    isBeforeSplit: boolean;
  };
};

export type SplitPart = {
  label: string;
  plantCount: number;
  isMother: boolean;
  zoneId: string;
  /** Harvested with the split (T153). Needed if it goes into a drying room while in flower. */
  harvest?: boolean;
  /** Its wet weight in grams as typed, optional, and how it was weighed. Only with `harvest`. */
  weight?: string;
  weighedAs?: string;
};
export type SplitInput = {
  batchId: string;
  date: string;
  timeZone: string;
  notes: string;
  parts: SplitPart[];
};
export type SplitState = {
  error?: string;
  ok?: boolean;
  /** Not saved: the stage or a room changed since the page loaded, so it loads again. */
  isStale?: boolean;
};

export type VoidState = {
  error?: string;
  ok?: boolean;
  /** Not saved: the batches it couldn't be undone on, and why. */
  blocked?: { id: string; name: string; reason: string }[];
  /** How many batches' notes it was added to, if it was several at once (T179). */
  batchesAdded?: number;
  /** How many batches' notes were changed, retagged or removed, if it was several at once (T200). */
  batchesFixed?: number;
  /** How many batches it was undone on, if it was several at once. */
  batchesUndone?: number;
};
export type FixDateState = {
  error?: string;
  ok?: boolean;
  /** The start was a guess and moved back to this time, to fit an earlier event. */
  startMovedTo?: Date;
  /** Not saved: the order looks wrong. Send this back as acceptedWarning to save anyway. */
  warning?: string;
  /** Not saved: the batches from the seed pop that the new date doesn't work for, and why. */
  blocked?: { id: string; name: string; reason: string }[];
  /** How many batches got the new date, if it was changed for a whole seed pop. */
  popChanged?: number;
  /** How many batches got the new date, if it was changed on several at once. */
  batchesChanged?: number;
  /** Of those, how many had a guessed start that moved back to fit. */
  withMovedStart?: number;
};

export type FixZoneState = {
  error?: string;
  ok?: boolean;
  /** Not saved: the zone looks wrong. Send this back as acceptedWarning to save anyway. */
  warning?: string;
  /** The batch has a later move, so its current zone didn't change. */
  hasLaterMove?: boolean;
  /** Fixed on several batches at once (T41b): how many changed. */
  batchesChanged?: number;
  /** Of those, how many had moved again since, so their current zone didn't change. */
  movedAgain?: number;
  /** Of those, how many were split originals (T51): only the history of their new batches changed. */
  splitOriginals?: number;
  /** One batch, a split original (T51): only the history of the batches split from it changed. */
  wasSplit?: boolean;
  /** One batch: what to say about its harvest (T153). */
  harvest?: ZoneFixHarvest;
  /** Several batches: how many are still in flower, in a drying room now (T153). */
  stillInFlower?: number;
  /** Several batches: how many keep a harvest saved with the move, not in a drying room now. */
  harvestsKept?: number;
  /** The batches that kept the whole save from going through, and why. */
  blocked?: { id: string; name: string; reason: string }[];
};

// Moves, events and splits on an archived batch (T60). Unarchive, edits and fixes still work.
const ARCHIVED_ERROR =
  "This batch is archived, so nothing new can be logged on it. Unarchive it first, with the Unarchive button on its page.";


/**
 * Reads the history a batch carries on from the batch it was split from, and from the one
 * before that if it was split more than once. Returns undefined if a split was undone.
 */
async function readInherited(tx: Transaction, splitEventId: string | null) {
  let history: ActiveEvent[] = [];
  let splitAt: Date | undefined;

  for (let splitId = splitEventId; splitId; ) {
    const [original] = await tx
      .select({ id: batches.id, splitEventId: batches.splitEventId })
      .from(events)
      .innerJoin(batches, eq(events.batchId, batches.id))
      .where(eq(events.id, splitId));
    const active = await readActiveEvents(tx, original.id);
    const split = await findSplit(tx, active, splitId);
    if (!split) return undefined;

    splitAt ??= split.occurredAt;
    history = [...carriedOver(active), ...history];
    splitId = original.splitEventId;
  }

  return { history, splitAt };
}

/**
 * Locks a batch and reads its events that still count, oldest first. `own` are the ones logged
 * on this batch. `logged` also has the history from before it was split off, if it was.
 * A batch that was split has no plants left, so it's refused unless `allowSplit` is set.
 */
async function lockBatch(tx: Transaction, batchId: string, { allowSplit = false } = {}) {
  // Lock the batch so two events sent at once are checked one after the other.
  const [batch] = await tx
    .select({
      phenoId: batches.phenoId,
      startingPlantCount: batches.startingPlantCount,
      splitEventId: batches.splitEventId,
      runId: batches.runId,
      joinedRunAt: batches.joinedRunAt,
    })
    .from(batches)
    .where(eq(batches.id, batchId))
    .for("update");
  if (!batch) return { error: "That batch doesn't exist." };

  const own = await readActiveEvents(tx, batchId);
  if (!allowSplit && own.some((e) => e.type === "split")) {
    return { error: "That batch was split, so it can't be changed. Undo the split first." };
  }
  const inherited = await readInherited(tx, batch.splitEventId);
  if (!inherited) return { error: "The split that made that batch was undone." };

  return {
    phenoId: batch.phenoId,
    startingPlantCount: batch.startingPlantCount,
    runId: batch.runId,
    joinedRunAt: batch.joinedRunAt,
    splitAt: inherited.splitAt,
    own,
    logged: [...inherited.history, ...own],
  };
}

/**
 * True if a pheno's strain is an autoflower, or undefined if there is no such pheno.
 * `lockStrain` keeps that from changing until the save is done. Never use it after locking a batch:
 * updateStrain locks the strain first, so the two could wait on each other.
 */
async function readIsAutoflower(tx: Transaction, phenoId: string, { lockStrain = false } = {}) {
  if (lockStrain) await lockStrainsOf(tx, [phenoId]);
  const [strain] = await tx
    .select({ isAutoflower: strains.isAutoflower })
    .from(phenos)
    .innerJoin(strains, eq(phenos.strainId, strains.id))
    .where(eq(phenos.id, phenoId));
  return strain?.isAutoflower;
}

/** `what` names the new event in errors, e.g. "move". */
type Placement = { day: string; timeZone: string; pickedAt: Date; what: string };

/**
 * Works out where an event on the picked day fits among a batch's events.
 * `splitAt` is when the batch was split off from another one, if it was.
 * If the day is before a start that was only a guess, `movedStart` is that start on an earlier
 * day, plus the first move if it goes along. Save them with replaceEvents along with the event.
 */
function placeAmong(
  logged: ActiveEvent[],
  splitAt: Date | undefined,
  { day, timeZone, pickedAt, what }: Placement,
) {
  if (splitAt && day < dayIn(timeZone, splitAt)) {
    return { error: `The ${what} can't be before the batch was split off.` };
  }

  const start = logged.find((e) => isStart(e.type));
  let movedStart: Replacement[] = [];
  if (start && day < dayIn(timeZone, start.occurredAt)) {
    if (!start.isEstimated) {
      return { error: `The ${what} can't be before the batch was ${start.type}.` };
    }
    const next = logged[logged.indexOf(start) + 1];
    movedStart = startMovedBack(start, next, pickedAt, timeZone).map((e) => ({
      ...e,
      reason: MOVED_BACK,
    }));
    const movedIds = movedStart.map((e) => e.id);
    logged = [...movedStart, ...logged.filter((e) => !movedIds.includes(e.id))];
  }

  // A backdated event has no real time, so put it after everything already logged that
  // day. Otherwise noon could land before a start or move logged that afternoon.
  let occurredAt = pickedAt;
  for (const time of [...logged.map((e) => e.occurredAt), ...(splitAt ? [splitAt] : [])]) {
    if (time > occurredAt && dayIn(timeZone, time) === day) occurredAt = time;
  }

  return {
    occurredAt,
    movedStart,
    before: logged.filter((e) => e.occurredAt <= occurredAt),
    after: logged.filter((e) => e.occurredAt > occurredAt),
  };
}

/**
 * Locks a batch and works out where a new event on the picked day fits among its events. Refuses an
 * archived batch (T60): a page left open from before it was archived can still send one. A note is
 * the exception (T155), since it never changes the stage, zone or plant count.
 */
async function placeEvent(
  tx: Transaction,
  { batchId, allowArchived = false, allowSplit = false, ...placement }: Placement & {
    batchId: string;
    allowArchived?: boolean;
    /** For something from before a split, logged on the original (T274). */
    allowSplit?: boolean;
  },
) {
  const batch = await lockBatch(tx, batchId, { allowSplit });
  if (batch.error !== undefined) return { error: batch.error };
  if (!allowArchived && batchStatus(batch.startingPlantCount, batch.logged).stage === "Archived") {
    return { error: ARCHIVED_ERROR };
  }
  const placed = placeAmong(batch.logged, batch.splitAt, placement);
  if (placed.error !== undefined) return { error: placed.error };

  return {
    phenoId: batch.phenoId,
    startingPlantCount: batch.startingPlantCount,
    runId: batch.runId,
    joinedRunAt: batch.joinedRunAt,
    own: batch.own,
    logged: batch.logged,
    ...placed,
  };
}

// What can still be logged from before a split (T274). None of these change the stage, zone or count.
const BEFORE_SPLIT: readonly ActiveEvent["type"][] = ["note", "height", "mother_start", "first_pistils"];

/**
 * The batch that had these plants on that day: the one it was split from, or the one before that, if the
 * day is before the split (T274). Every batch from that split shows what's logged there.
 */
async function batchOnDay(tx: Transaction, batchId: string, day: string, timeZone: string): Promise<string> {
  const [found] = await tx
    .select({ splitAt: events.occurredAt, originalId: events.batchId })
    .from(batches)
    .innerJoin(events, eq(batches.splitEventId, events.id))
    .where(eq(batches.id, batchId));
  return found && day < dayIn(timeZone, found.splitAt) ? batchOnDay(tx, found.originalId, day, timeZone) : batchId;
}

/**
 * Works out a new batch's first events from the form, oldest first: just the start and the move,
 * or every step up to its current stage if the batch is already growing.
 */
function readFirstEvents(
  formData: FormData,
  origin: Origin,
  isAutoflower: boolean,
):
  | { events: ExistingEvent[]; error?: undefined }
  | { events?: undefined; error: string; strainChanged?: boolean } {
  const timeZone = String(formData.get("timeZone") ?? "");

  if (formData.get("isExisting") === "on") {
    const stage = formData.get("stage");
    if (!isCurrentStage(stage)) return { error: "Pick the stage it's in now." };
    const mismatch = stageOriginError(stage, origin);
    if (mismatch) return { error: mismatch };
    // A form opened before the strain changed asked for the other kind of date.
    if ((stage === "Flower" || stage === "Drying") && formData.get("flowerStep") !== flowerStep(isAutoflower)) {
      return { error: strainChangedError(isAutoflower), strainChanged: true };
    }
    return firstEvents({
      steps: { kind: "existing", stage, dates: readStepDates(formData) },
      origin,
      isAutoflower,
      timeZone,
    });
  }

  return firstEvents({
    steps: { kind: "new", day: String(formData.get("date") ?? "") },
    origin,
    isAutoflower,
    timeZone,
  });
}

/**
 * The duplicate question for a new clone batch (T181), if a current batch of the pheno was cut on
 * the picked day and is in that zone now, or for one that's already growing (T183), if one is in
 * that stage and zone now. Worked out from `loadBatches`, like the form's yellow line, so both
 * follow the same rules. None if the label is taken: that save is refused anyway.
 */
async function duplicateCheck(
  formData: FormData,
  phenoId: string,
  zoneId: string,
  label: string,
): Promise<string | undefined> {
  const isExisting = formData.get("isExisting") === "on";
  const stage = formData.get("stage");
  const day = String(formData.get("date") ?? "");
  const timeZone = String(formData.get("timeZone") ?? "");
  // Something's missing, so the save is refused with its own message.
  if (isExisting ? !isCurrentStage(stage) : !day || !timeZone) return undefined;
  const { batches: loaded, zoneNames } = await loadBatches();
  const ofPheno = loaded.filter((b) => b.phenoId === phenoId);
  if (ofPheno.some((b) => b.label.toLowerCase() === label.toLowerCase())) return undefined;
  if (ofPheno.length === 0) return undefined;
  const name = `${ofPheno[0].strainName} #${ofPheno[0].phenoNumber}`;
  if (isExisting) {
    if (!isCurrentStage(stage)) return undefined;
    const same = duplicateExisting(ofPheno, phenoId, stage, zoneId);
    return same && existingQuestion(name, same, zoneNames.get(zoneId));
  }
  const cut = duplicateCut(cutsOf(ofPheno, (id) => zoneNames.get(id)), phenoId, day, timeZone, zoneId);
  if (!cut) return undefined;
  return duplicateQuestion(name, formatCalendarDay(day), cut);
}

/**
 * Saves a batch with its first events, all or nothing: "sown" or "cloned" and "moved", plus the
 * steps in between if it's already growing.
 */
export async function createBatch(formData: FormData): Promise<CreateBatchState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const phenoId = String(formData.get("phenoId") ?? "");
  const origin = formData.get("origin");
  const label = String(formData.get("label") ?? "").trim();
  const startingPlantCount = Number(formData.get("plantCount"));
  const isMother = formData.get("isMother") === "on";
  const zoneId = String(formData.get("zoneId") ?? "");
  // Only clones are cut from something (T63).
  const motherBatchId = (origin === "clone" && String(formData.get("motherBatchId") ?? "")) || null;

  if (!phenoId) return { error: "Pick a strain and pheno." };
  if (motherBatchId && !isId(motherBatchId)) return { error: "The batch you picked under Cut from doesn't exist." };
  if (!isOrigin(origin)) return { error: "Pick seed or clone." };
  if (!label) return { error: "Label is required." };
  if (
    !Number.isInteger(startingPlantCount) ||
    startingPlantCount < 1 ||
    startingPlantCount > MAX_PLANT_COUNT
  ) {
    return { error: `Plant count must be a whole number from 1 to ${MAX_PLANT_COUNT}.` };
  }
  if (!zoneId) return { error: "Pick a starting zone." };
  const huntPick = readHuntPick(formData);
  if (huntPick.error !== undefined) return { error: huntPick.error };

  // A new clone batch of a pheno already cut that day into the same zone (T181), or an existing one
  // of a pheno that's already in that stage and zone (T183). A warning, not a guard: read before the
  // transaction, like the list it matches. A new batch from seed isn't asked.
  // Skipped for one that's saved already, which would be its own duplicate (T328).
  if ((origin === "clone" || formData.get("isExisting") === "on") && !(await isSavedAlready(formData))) {
    let question: string | undefined;
    try {
      question = await duplicateCheck(formData, phenoId, zoneId, label);
    } catch (err) {
      // Returned instead of thrown so the form keeps what was typed.
      console.error("createBatch failed", err);
      return { error: "Couldn't save the batch. Please try again." };
    }
    if (question && question !== String(formData.get("acceptedWarning") ?? "")) {
      return { warning: question };
    }
  }

  const batchId = crypto.randomUUID();

  let result: CreateBatchState;
  try {
    result = await db.transaction((tx) => once(tx, formData, isOk, async (): Promise<CreateBatchState> => {
      const isAutoflower = await readIsAutoflower(tx, phenoId, { lockStrain: true });
      if (isAutoflower === undefined) return { error: "That pheno doesn't exist." };
      const first = readFirstEvents(formData, origin, isAutoflower);
      if (first.error !== undefined) return first;
      const badZone = await zoneError(tx, [zoneId]);
      if (badZone) return { error: badZone };
      const [pheno] = await tx.select({ strainId: phenos.strainId }).from(phenos).where(eq(phenos.id, phenoId));
      const hunt = await openHunt(tx, huntPick.pick, pheno.strainId, String(formData.get("acceptedStrains") ?? ""));
      if (hunt.error !== undefined) return { error: hunt.error };
      if (hunt.question !== undefined) return { strainQuestion: hunt.question };
      const badMother =
        motherBatchId && (await motherError(tx, { motherId: motherBatchId, phenoId, ownIds: [batchId] }));
      if (badMother) return { error: badMother };

      await insertBatches(
        tx,
        [{ id: batchId, phenoId, label, startingPlantCount, isMother, motherBatchId }],
        zoneId,
        first.events,
      );
      await hunt.join([batchId]);
      return { ok: true };
    }));
  } catch (err) {
    if (isUniqueViolation(err, "batches_pheno_id_label_unique")) {
      return { error: `This pheno already has a batch labeled "${label}".` };
    }
    if (isUniqueViolation(err, "hunts_name_unique")) {
      return { error: "A hunt with that name already exists. Pick it from the list instead." };
    }
    // Returned instead of thrown so the form keeps what was typed.
    console.error("createBatch failed", err);
    return { error: "Couldn't save the batch. Please try again." };
  }

  // After a strain change, so the form asks for the right date.
  if (result.ok || result.strainChanged) refresh();
  return result;
}

/**
 * Pops seeds of one strain: a new pheno and a batch of 1 plant per seed, each with its
 * "sown" and first "moved" events, all or nothing. If they're already growing, also the steps
 * up to their current stage.
 */
export async function popSeeds(formData: FormData): Promise<PopSeedsState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const strainId = String(formData.get("strainId") ?? "");
  const count = Number(formData.get("count"));
  const label = String(formData.get("label") ?? "").trim();
  // One for the whole pop, or one for each plant (T234).
  const zoneIds = formData.getAll("zoneId").map(String).filter(Boolean);
  // The numbers the form said it would use, so a pop never lands on others without asking.
  const shown = String(formData.get("numbers") ?? "");
  const sex: PhenoSex | null = formData.get("isFeminized") === "on" ? "female" : null;

  if (!strainId) return { error: "Pick a strain." };
  if (!label) return { error: "Label is required." };
  if (zoneIds.length === 0) return { error: "Pick a zone." };
  if (zoneIds.length > 1 && zoneIds.length !== count) return { error: "Pick as many zones as there are plants." };
  if (new Set(zoneIds).size !== zoneIds.length) return { error: "Each plant needs a zone of its own." };
  const tag = readTag(String(formData.get("tag") ?? ""));
  if (tag.error !== undefined) return { error: tag.error };
  const huntPick = readHuntPick(formData);
  if (huntPick.error !== undefined) return { error: huntPick.error };
  // The seeds in the app they come from, if any (T120).
  const seedLotId = String(formData.get("seedLotId") ?? "") || null;
  if (seedLotId && !isId(seedLotId)) return { error: "Unknown seeds." };

  let result: PopSeedsState;
  try {
    result = await db.transaction((tx) => once(tx, formData, (r) => r.added !== undefined, async (): Promise<PopSeedsState> => {
      // Lock the strain so two pops sent at once can't pick the same pheno numbers.
      const [strain] = await tx
        .select({ isAutoflower: strains.isAutoflower, origin: strains.origin })
        .from(strains)
        .where(eq(strains.id, strainId))
        .for("update");
      if (!strain) return { error: "That strain doesn't exist." };
      const firstSteps = readFirstEvents(formData, "seed", strain.isAutoflower);
      if (firstSteps.error !== undefined) return firstSteps;
      const badZone = await zoneError(tx, zoneIds);
      if (badZone) return { error: badZone };

      // After the last number from seed, skipping cuts' numbers (T206): a number never goes to
      // another plant (T92).
      const strainPhenos = await tx
        .select({ id: phenos.id, number: phenos.number, isCut: phenos.isCut })
        .from(phenos)
        .where(eq(phenos.strainId, strainId));
      const numbering = phenoNumbering(
        strain.origin,
        strainPhenos,
        await loadSownPhenos(tx, strainId),
      );
      const numbers = popNumbers(numbering, count);
      if (typeof numbers === "string") return { error: numbers };
      if (numbers.join(",") !== shown) {
        return {
          error: `This strain or its phenos changed since the form opened. Nothing was saved. ${popPreview(numbers, numbering)} Check and save again.`,
          phenosChanged: true,
        };
      }

      const seedError = seedLotId && (await seedLotError(tx, seedLotId, { strainId, count }));
      if (seedError) return { error: seedError };

      const hunt = await openHunt(tx, huntPick.pick, strainId, String(formData.get("acceptedStrains") ?? ""));
      if (hunt.error !== undefined) return { error: hunt.error };
      if (hunt.question !== undefined) return { strainQuestion: hunt.question };

      const seeds = numbers.map((number) => ({
        number,
        phenoId: crypto.randomUUID(),
        batchId: crypto.randomUUID(),
      }));
      await tx
        .insert(phenos)
        .values(seeds.map((s) => ({ id: s.phenoId, strainId, number: s.number, sex, tag: tag.tag, seedLotId })));
      // Links the batches, so their sown date can be fixed in one go.
      const seedPopId = crypto.randomUUID();
      await insertBatchList(
        tx,
        seeds.map((s, i) => ({
          batch: { id: s.batchId, phenoId: s.phenoId, label, startingPlantCount: 1, seedPopId },
          zoneId: zoneIds[i] ?? zoneIds[0],
          first: firstSteps.events,
        })),
      );
      await hunt.join(seeds.map((s) => s.batchId));

      return { added: popAdded(numbers) };
    }));
  } catch (err) {
    if (isUniqueViolation(err, "hunts_name_unique")) {
      return { error: "A hunt with that name already exists. Pick it from the list instead." };
    }
    // Returned instead of thrown so the form keeps what was typed.
    console.error("popSeeds failed", err);
    return { error: "Couldn't save the seeds. Nothing was added. Please try again." };
  }

  // After a strain change, so the form asks for the right date, or shows the right numbers.
  if (result.added || result.strainChanged || result.phenosChanged) refresh();
  return result;
}

/** Reads and checks the fields that moving one batch and moving several have in common. */
function readMoveFields(formData: FormData) {
  const zoneId = String(formData.get("zoneId") ?? "");
  const day = String(formData.get("date") ?? "");
  const timeZone = String(formData.get("timeZone") ?? "");
  const notes = String(formData.get("notes") ?? "").trim();
  const { occurredAt: pickedAt, error: dateError } = pickedTime(day, timeZone);

  if (!zoneId) return { error: "Pick a zone." };
  if (dateError !== undefined) return { error: dateError };
  if (notes.length > MAX_NOTES_LENGTH) {
    return { error: `Notes can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }
  // The optional wet weight typed under the harvest question, when it's about one batch.
  const weight = parseWeight(String(formData.get("harvestWeight") ?? ""));
  if (weight.error !== undefined) return { error: weight.error };
  const weighedAs = readWeighedAs("harvested", weight.grams, formData.get("harvestWeighedAs"));
  if (weighedAs.error !== undefined) return { error: weighedAs.error };
  if (weight.grams !== null && formData.get("harvestToo") !== "yes") {
    return {
      error:
        "A weight was typed, but the harvest isn't being logged. Clear the weight, or pick Harvest and move.",
    };
  }
  return {
    zoneId,
    day,
    harvestGrams: weight.grams,
    harvestWeighedAs: weighedAs.weighedAs,
    timeZone,
    pickedAt,
    notes: notes || null,
    // The answer to HarvestQuestion, if it was asked. It only counts for the question it was given on.
    harvestToo: formData.get("harvestToo"),
    harvestKey: formData.get("harvestKey"),
  };
}

type MoveFields = Exclude<ReturnType<typeof readMoveFields>, { error: string }>;

/** Locks a batch and works out its "moved" event, without saving it. */
async function prepareMove(
  tx: Transaction,
  batchId: string,
  fields: Pick<MoveFields, "zoneId" | "day" | "timeZone" | "pickedAt" | "notes">,
) {
  const { zoneId, day, timeZone, pickedAt, notes } = fields;
  const placed = await placeEvent(tx, { batchId, day, timeZone, pickedAt, what: "move" });
  if (placed.error !== undefined) return { error: placed.error };
  const { startingPlantCount, logged, occurredAt, movedStart, before, after } = placed;
  const isInZone = batchStatus(startingPlantCount, before).zoneId === zoneId;
  // From every event, not just those before the move, so a later loss counts.
  const now = batchStatus(startingPlantCount, logged);

  return {
    movedStart,
    isAlreadyThere: isInZone && movedStart.length === 0,
    // Only in that zone because the first move went back along with a guessed start, so it's the
    // start date that's wrong.
    needsStartFix: isInZone && movedStart.length > 0,
    hasLaterMove: after.some((e) => e.type === "moved"),
    plantCount: now.plantCount,
    asksForHarvest: asksForHarvest(now, startingPlantCount, before, after),
    event: {
      id: crypto.randomUUID(),
      type: "moved" as const,
      occurredAt,
      batchId,
      userId: DEFAULT_USER_ID,
      zoneId,
      notes,
      // The real clock, not now(), which is from before any wait for the lock above.
      createdAt: sql`clock_timestamp()`,
    },
  };
}

type PreparedMove = Exclude<Awaited<ReturnType<typeof prepareMove>>, { error: string }>;

/** The type of the room each zone is in, by zone ID. */
async function roomTypes(tx: Transaction, zoneIds: string[]): Promise<Map<string, RoomType>> {
  const found = await tx
    .select({ zoneId: zones.id, type: rooms.type })
    .from(zones)
    .innerJoin(tables, eq(zones.tableId, tables.id))
    .innerJoin(rooms, eq(tables.roomId, rooms.id))
    .where(inArray(zones.id, zoneIds));
  return new Map(found.map((z) => [z.zoneId, z.type]));
}

/**
 * Saves moves, all to the same zone. If that zone is in a drying room, batches still in flower were
 * probably cut the same day, so it asks first whether to log their harvest too (T79). Nothing is
 * saved until that's answered. The harvest can have a wet weight only when it's about one batch;
 * otherwise the weighing screen adds them.
 */
async function saveMoves(
  tx: Transaction,
  moves: PreparedMove[],
  { zoneId, day, harvestToo, harvestKey: answeredKey, harvestGrams, harvestWeighedAs }: MoveFields,
  form: "move" | "moveSeveral",
): Promise<
  | { askHarvest: HarvestQuestion; error?: undefined }
  | { error: string; askHarvest?: undefined }
  | { askHarvest?: undefined; error?: undefined; harvested: number }
> {
  const roomType = (await roomTypes(tx, [zoneId])).get(zoneId);
  const inFlower = isHarvestRoom(roomType) ? moves.filter((m) => m.asksForHarvest) : [];

  if (inFlower.length > 0) {
    const key = harvestKey(day, inFlower.map((m) => m.event.batchId));
    const isAnswered = (harvestToo === "yes" || harvestToo === "no") && answeredKey === key;
    if (!isAnswered) {
      return {
        askHarvest: {
          key,
          day,
          isFreezer: roomType === "freezer",
          batches: inFlower.length,
          plants: plantTotal(inFlower),
          moving: moves.length,
          movingPlants: plantTotal(moves),
        },
      };
    }
  } else {
    // Move can ask before Save (T210), so a "yes" can come with nothing left to harvest.
    const unasked = unaskedHarvestError(harvestToo, form);
    if (unasked !== undefined) return { error: unasked };
  }

  const harvests = harvestToo === "yes" ? inFlower : [];
  // A weight is one batch's, so it's only offered when the question is about one (T79). Checked
  // before anything is saved. The first check is only a backstop since T210: a "no" with a weight
  // is refused in readMoveFields, and a "yes" with nothing to harvest by unaskedHarvestError.
  if (harvestGrams !== null && harvests.length === 0) {
    return {
      error:
        "This batch isn't being harvested any more, e.g. it was harvested on another phone, so the weight wasn't saved. Clear the weight to move it.",
    };
  }
  if (harvestGrams !== null && harvests.length > 1) {
    return { error: "A weight can only go with one batch. Leave it out, and add the weights under Weights on Home after." };
  }
  for (const { event, movedStart } of moves) await replaceEvents(tx, event.batchId, movedStart);
  if (harvests.length > 0) {
    // At the same time as the move, but saved before it, so its createdAt puts it first.
    await tx.insert(events).values(
      harvests.map(({ event }) => ({
        id: crypto.randomUUID(),
        type: roomType === "freezer" ? ("frozen" as const) : ("harvested" as const),
        occurredAt: event.occurredAt,
        batchId: event.batchId,
        userId: DEFAULT_USER_ID,
        weightGrams: harvestGrams,
        weighedAs: harvestWeighedAs,
        createdAt: sql`clock_timestamp()`,
      })),
    );
  }
  await tx.insert(events).values(moves.map((m) => m.event));
  return { harvested: harvests.length };
}

/** Saves a "moved" event. The batch's current zone is worked out from its latest move. */
export async function moveBatch(formData: FormData): Promise<MoveBatchState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const batchId = String(formData.get("batchId") ?? "");
  const fields = readMoveFields(formData);

  if (!batchId) return { error: "Pick a batch." };
  if (fields.error !== undefined) return { error: fields.error };

  let result: MoveBatchState;
  try {
    result = await db.transaction((tx) => once(tx, formData, isOk, async (): Promise<MoveBatchState> => {
      const badZone = await zoneError(tx, [fields.zoneId]);
      if (badZone) return { error: badZone };
      const move = await prepareMove(tx, batchId, fields);
      if (move.error !== undefined) return { error: move.error };
      if (move.isAlreadyThere) {
        return { error: "The batch was already in that zone on that date." };
      }
      if (move.needsStartFix) {
        return {
          error:
            "This batch's start date is only a guess, and it's later than this move. If the batch was already in that zone by then, change its sown or cloned date with \"Fix a mistake\".",
        };
      }

      const saved = await saveMoves(tx, [move], fields, "move");
      if (saved.askHarvest) return { askHarvest: saved.askHarvest };
      if (saved.error !== undefined) return { error: saved.error };
      return {
        ok: true,
        hasLaterMove: move.hasLaterMove,
        startMovedTo: move.movedStart.at(0)?.occurredAt,
      };
    }));
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("moveBatch failed", err);
    return { error: "Couldn't save the move. Please try again." };
  }

  if (result.ok) refresh();
  return result;
}

export type MoveTableState = { error?: string; ok?: boolean; /** Not saved: send it back as acceptedWarning to save. */ warning?: string };

/** "A", "A and B", or "A, B, C and 2 more". */
function namesOf(names: string[]): string {
  const shown = names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names;
  return [shown.slice(0, -1).join(", "), ...shown.slice(-1)].filter(Boolean).join(" and ");
}

type MoveTableResult = MoveTableState & { isStale?: boolean };

/**
 * Puts a table in another room (T66), all or nothing. If it was carried there on a day, the new room
 * gets a table like it, every batch on it a normal move to the same zone there, and the old one is
 * hidden (T65), so older entries and readings keep the old room. If it was always there, only its
 * room changes, on past entries too. Always says first which batches it's about.
 *
 * Locks both rooms, the tables and their zones, then the batches, each in ID order. The zones only
 * as much as keeps new plants out (zoneError), so a fix that copies an old move never waits on it.
 */
async function carryTable(tx: Transaction, formData: FormData): Promise<MoveTableResult> {
  const get = (name: string) => String(formData.get(name) ?? "");
  const [tableId, roomId, how, day, timeZone] = ["tableId", "roomId", "how", "date", "timeZone"].map(get);
  const name = get("tableName").trim();
  if (!isId(tableId)) return { error: "Pick a table." };
  if (!isId(roomId)) return { error: "Pick a room." };
  if (how !== "moved" && how !== "wrong") return { error: "Say what happened to the table." };
  if (!name) return { error: "Table name is required." };
  const picked = how === "moved" ? pickedTime(day, timeZone) : undefined;
  if (picked?.error !== undefined) return { error: picked.error };

  const [unlocked] = await tx.select({ roomId: tables.roomId }).from(tables).where(eq(tables.id, tableId));
  if (!unlocked) return { error: "That table doesn't exist." };
  const bothRooms = await tx
    .select()
    .from(rooms)
    .where(inArray(rooms.id, [unlocked.roomId, roomId]))
    .orderBy(asc(rooms.id))
    .for("update");
  const room = bothRooms.find((r) => r.id === roomId);
  if (!room) return { error: "That room doesn't exist." };
  if (room.hiddenAt) return { error: `${room.name} is hidden. Bring it back on the Rooms page first.` };
  const inBoth = await tx
    .select()
    .from(tables)
    .where(inArray(tables.roomId, [unlocked.roomId, roomId]))
    .orderBy(asc(tables.id))
    .for("no key update");
  const table = inBoth.find((t) => t.id === tableId);
  const stale = { error: "This table was changed after you opened this form. Nothing was saved. Close its Edit form, then open it again.", isStale: true };
  if (!table || table.hiddenAt) return stale;
  if (table.roomId === roomId) return { error: `${table.name} is already in ${room.name}.` };
  const sameName = inBoth.find((t) => t.roomId === roomId && t.name.toLowerCase() === name.toLowerCase());
  if (sameName && !sameName.hiddenAt) {
    return { error: `${room.name} already has a table named "${sameName.name}". Give this one another name there.` };
  }
  const zoneRows = await tx
    .select()
    .from(zones)
    .where(inArray(zones.tableId, [tableId, ...(sameName ? [sameName.id] : [])]))
    .orderBy(asc(zones.id))
    .for("no key update");
  const own = zoneRows.filter((z) => z.tableId === tableId);
  const shape = { name: table.name, zones: own.map((z) => ({ spot: z.label, label: z.ownLabel ?? z.label, isHidden: z.hiddenAt !== null })) };
  if (tableValues(shape) !== get("opened")) return stale;
  const spotOf = new Map(own.map((z) => [z.id, z]));

  // Every batch that was ever on it. Undone splits don't count, and lockBatch refuses those.
  const everOn = await tx
    .selectDistinct({ id: events.batchId })
    .from(events)
    .where(inArray(events.zoneId, own.map((z) => z.id)));
  const onIt: { id: string; zoneId: string; since: Date; stage?: ReturnType<typeof batchStatus>["stage"] }[] = [];
  const left: string[] = [];
  let pastCount = 0;
  for (const { id } of everOn.sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const batch = await lockBatch(tx, id, { allowSplit: true });
    if (batch.error !== undefined) continue;
    const { own: ownEvents } = batch;
    const last = ownEvents.findLast((e) => e.type === "moved" && spotOf.has(e.zoneId ?? ""));
    if (!last) continue;
    pastCount++;
    const end = ownEvents.slice(ownEvents.indexOf(last) + 1).find((e) => e.type === "moved" || e.type === "archived" || e.type === "split");
    if (!end) onIt.push({ id, zoneId: last.zoneId!, since: last.occurredAt, stage: batchStatus(batch.startingPlantCount, batch.logged).stage });
    else if (how === "moved" && dayIn(timeZone, end.occurredAt) > day) left.push(await batchName(tx, id));
  }

  const inHidden = onIt.filter((b) => spotOf.get(b.zoneId)!.hiddenAt);
  if (how === "moved" && inHidden.length > 0) {
    return { error: `${namesOf(await Promise.all(inHidden.map((b) => batchName(tx, b.id))))} ${inHidden.length === 1 ? "is" : "are"} in a zone this table no longer has. Move ${inHidden.length === 1 ? "it" : "them"} to another zone first.` };
  }
  const names: string[] = [];
  for (const b of onIt) names.push(await batchName(tx, b.id));
  names.sort((a, b) => a.localeCompare(b, "en", { numeric: true }));

  // Nothing was ever on it, or it was always there: only its room changes.
  if (how === "wrong" || (everOn.length === 0 && !sameName)) {
    if (sameName) return { error: `${room.name} has a hidden table named "${sameName.name}". Give this one another name there.` };
    const inFlower = isHarvestRoom(room.type) ? onIt.filter((b) => b.stage === "Flower").length : 0;
    const warning =
      pastCount > 0
        ? `${batchCount(pastCount)} ${pastCount === 1 ? "has" : "have"} been on ${table.name}, archived ones too. All their past entries on it will say ${room.name}, and their room conditions will use that room's readings.${inFlower > 0 ? ` ${batchCount(inFlower)} on it ${inFlower === 1 ? "is" : "are"} still in flower, and no harvest is logged.` : ""}`
        : undefined;
    if (warning && warning !== get("acceptedWarning")) return { warning };
    await tx.update(tables).set({ roomId, name }).where(eq(tables.id, tableId));
    return { ok: true };
  }

  // Zones the table lost earlier (T68) stay behind with the old one.
  const spots = own.filter((z) => !z.hiddenAt);
  const newSpots = zoneRows.filter((z) => z.tableId === sameName?.id && !z.hiddenAt);
  const isSameShape = newSpots.length === spots.length && spots.every((z) => newSpots.some((n) => n.label === z.label));
  if (sameName && !isSameShape) {
    return { error: `${room.name} has a hidden table named "${sameName.name}" with other zones. Give this one another name there.` };
  }
  const labels = new Set(spots.map((z) => (z.ownLabel ?? z.label).toLowerCase()));
  const isLabelTaken = zoneRows.some((z) => z.tableId === sameName?.id && z.hiddenAt && labels.has((z.ownLabel ?? z.label).toLowerCase()));
  if (sameName && isLabelTaken) {
    return { error: `${room.name} has a hidden table named "${sameName.name}", and a hidden zone on it has the same label as one here. Give this table another name there.` };
  }
  const newZone = new Map(spots.map((z) => [z.label, newSpots.find((n) => n.label === z.label)?.id ?? crypto.randomUUID()]));

  const moves: PreparedMove[] = [];
  const movedLater: string[] = [];
  const startsMoved: string[] = [];
  const toHarvest: string[] = [];
  let latest = day;
  for (const b of onIt) {
    const zoneId = newZone.get(spotOf.get(b.zoneId)!.label)!;
    const move = await prepareMove(tx, b.id, { zoneId, day, timeZone, pickedAt: picked!.occurredAt, notes: null });
    const label = await batchName(tx, b.id);
    if (move.error !== undefined) return { error: `Nothing was moved. ${label}: ${move.error}` };
    if (move.hasLaterMove) {
      movedLater.push(label);
      const since = dayIn(timeZone, b.since);
      if (since > latest) latest = since;
    } else moves.push(move);
    if (move.movedStart.length > 0) startsMoved.push(label);
    if (move.asksForHarvest) toHarvest.push(label);
  }
  if (movedLater.length > 0) {
    return {
      error: `Nothing was moved. ${namesOf(movedLater)} ${movedLater.length === 1 ? "was" : "were"} moved onto this table or between its zones after ${formatCalendarDay(day)}. Pick ${formatCalendarDay(latest)} or later.`,
    };
  }
  if (isHarvestRoom(room.type) && toHarvest.length > 0) {
    return { error: `Nothing was moved. ${namesOf(toHarvest)} ${toHarvest.length === 1 ? "is" : "are"} still in flower. Log the harvest first, with Harvest several on the Batches page, then move the table.` };
  }

  const text = [
    moves.length > 0
      ? `${batchCount(moves.length)} on it ${moves.length === 1 ? "gets" : "get"} a move to ${room.name} on ${formatCalendarDay(day)}: ${names.join(", ")}.`
      : `No batch is on it now, so only the table moves to ${room.name}.`,
    `${table.name} is then hidden in the old room, so older entries keep that room.`,
  ];
  if (left.length > 0) {
    text.push(`${left.join(", ")} ${left.length === 1 ? "was" : "were"} on it after that day but left since, so ${left.length === 1 ? "that one keeps" : "those keep"} the old room.`);
  }
  if (startsMoved.length > 0) {
    text.push(`${startsMoved.join(", ")} ${startsMoved.length === 1 ? "has a guessed start date" : "have guessed start dates"} after that day, so ${startsMoved.length === 1 ? "it moves" : "they move"} back and the day counts change.`);
  }
  if (sameName) {
    text.push(`${room.name} has a hidden "${sameName.name}" with the same zones, and that one is brought back as this table. If it's not the same table, type another name.`);
  }
  if (feedingNow(await feedingRows(tx, [tableId])).get(tableId)?.reservoirId) {
    text.push(`Its reservoir isn't carried along: pick it again for the table in ${room.name}, on the reservoir's page.`);
  }
  const running = await programsOn(tx, tableId);
  if (running.length > 0) {
    text.push(`${running.join(" and ")} ${running.length === 1 ? "isn't" : "aren't"} carried along: put ${running.length === 1 ? "it" : "them"} on the table again on ${room.name}'s Plants page.`);
  }
  const warning = text.join(" ");
  if (warning !== get("acceptedWarning")) return { warning };

  const newId = sameName?.id ?? crypto.randomUUID();
  const ended = sameName ? [tableId, sameName.id] : [tableId];
  await endFeeding(tx, ended, day);
  await endPrograms(tx, ended);
  if (sameName) {
    await tx.update(tables).set({ hiddenAt: null, movedToTableId: null, name }).where(eq(tables.id, sameName.id));
    for (const z of spots) {
      await tx.update(zones).set({ ownLabel: z.ownLabel }).where(eq(zones.id, newZone.get(z.label)!));
    }
  } else {
    await tx.insert(tables).values({ id: newId, roomId, name, lengthFt: table.lengthFt, widthFt: table.widthFt, createdAt: sql`clock_timestamp()` });
    await tx.insert(zones).values(spots.map((z) => ({ id: newZone.get(z.label)!, tableId: newId, label: z.label, ownLabel: z.ownLabel })));
  }
  for (const { event, movedStart } of moves) await replaceEvents(tx, event.batchId, movedStart);
  if (moves.length > 0) await tx.insert(events).values(moves.map((m) => m.event));
  await tx.update(tables).set({ hiddenAt: new Date(), movedToTableId: newId }).where(eq(tables.id, tableId));
  return { ok: true };
}

/** Locks every batch that was ever on these tables, in ID order, before a save goes through them one table at a time. */
async function lockBatchesOnTables(tx: Transaction, tableIds: string[]) {
  const on = tx.select({ id: events.batchId }).from(events).innerJoin(zones, eq(events.zoneId, zones.id)).where(inArray(zones.tableId, tableIds));
  await tx.select({ id: batches.id }).from(batches).where(inArray(batches.id, on)).orderBy(asc(batches.id)).for("update");
}

/**
 * Moves a table to another room (`carryTable`), or several from the same room together (T267): `also` has
 * the others, each as it was when the form opened, and they keep their names. All or nothing: everything
 * is saved first, and taken back if the grower hasn't agreed to what it says yet.
 */
export async function moveTable(formData: FormData): Promise<MoveTableState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const others = [...new Set(formData.getAll("also").map(String))].filter((id) => id !== formData.get("tableId"));
  if (!others.every((id) => isId(id))) return { error: "Pick the tables again." };
  if (others.length > 0 && formData.get("how") !== "moved") return { error: "Only tables that were moved there with their plants can go together." };

  let result: MoveTableResult = {};
  try {
    result = await db.transaction(async (tx): Promise<MoveTableResult> => {
      if (others.length === 0) return carryTable(tx, formData);
      const all = [String(formData.get("tableId")), ...others];
      if (!all.every((id) => isId(id)) || !isId(String(formData.get("roomId")))) return { error: "Pick a table." };
      const found = await tx.select({ roomId: tables.roomId }).from(tables).where(inArray(tables.id, all));
      if (new Set(found.map((t) => t.roomId)).size !== 1) return { error: "Those tables aren't in one room anymore. Nothing was saved. Reload the page.", isStale: true };
      // Everything carryTable locks for each, in the same order as it does.
      await tx.select({ id: rooms.id }).from(rooms).where(inArray(rooms.id, [found[0].roomId, String(formData.get("roomId"))])).orderBy(asc(rooms.id)).for("update");
      await tx.select({ id: tables.id }).from(tables).where(inArray(tables.roomId, [found[0].roomId, String(formData.get("roomId"))])).orderBy(asc(tables.id)).for("no key update");
      await tx.select({ id: zones.id }).from(zones).where(inArray(zones.tableId, all)).orderBy(asc(zones.id)).for("no key update");
      await lockBatchesOnTables(tx, all);

      const said: string[] = [];
      for (const id of all) {
        const one = new FormData();
        for (const name of ["roomId", "how", "date", "timeZone"]) one.set(name, String(formData.get(name) ?? ""));
        one.set("tableId", id);
        const isFirst = id === all[0];
        one.set("opened", String(formData.get(isFirst ? "opened" : `opened-${id}`) ?? ""));
        const [table] = await tx.select({ name: tables.name }).from(tables).where(eq(tables.id, id));
        one.set("tableName", isFirst ? String(formData.get("tableName") ?? "") : (table?.name ?? ""));
        let saved = await carryTable(tx, one);
        if (saved.warning) {
          said.push(`${table.name}: ${saved.warning}`);
          one.set("acceptedWarning", saved.warning);
          saved = await carryTable(tx, one);
        }
        if (!saved.ok) {
          result = saved.error ? { ...saved, error: `${table?.name ?? "A table"}: ${saved.error}` } : saved;
          return tx.rollback();
        }
      }
      const warning = said.join("\n");
      if (warning === String(formData.get("acceptedWarning") ?? "")) return { ok: true };
      result = { warning };
      return tx.rollback();
    });
  } catch (err) {
    // Taken back on purpose, with what to say in `result`.
    if (!(err instanceof TransactionRollbackError)) {
      // Returned instead of thrown so the form keeps what was typed.
      console.error("moveTable failed", err);
      return { error: "Couldn't move the table. Nothing was changed. Please try again." };
    }
  }

  if (result.ok || result.isStale) refresh();
  return result;
}

/**
 * Takes back a table's move to another room (T266): the move of every batch that came along no longer
 * counts, the old table is back in its room, and this one is hidden, with its code opening the old one. As
 * if it never moved, so batches that left since keep their later moves. Refused if something was put on it
 * since. Always says first what happens.
 */
export async function undoTableMove(formData: FormData): Promise<MoveTableState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const tableId = String(formData.get("tableId") ?? "");
  const timeZone = String(formData.get("timeZone") ?? "");
  if (!isId(tableId)) return { error: "Pick a table." };
  if (pickedTime("2026-01-01", timeZone).error !== undefined) return { error: "Reload the page and try again." };

  let result: MoveTableResult;
  try {
    result = await db.transaction(async (tx): Promise<MoveTableResult> => {
      const stale = { error: "This table was changed after you opened this form. Nothing was saved. Close its Edit form, then open it again.", isStale: true };
      const pair = await tx.select({ id: tables.id, roomId: tables.roomId }).from(tables).where(or(eq(tables.id, tableId), and(eq(tables.movedToTableId, tableId), isNotNull(tables.hiddenAt))));
      if (pair.length !== 2) return stale;
      // Locked like carryTable: both rooms, their tables, the zones, then the batches.
      const roomIds = pair.map((t) => t.roomId);
      const bothRooms = await tx.select().from(rooms).where(inArray(rooms.id, roomIds)).orderBy(asc(rooms.id)).for("update");
      const inBoth = await tx.select().from(tables).where(inArray(tables.roomId, roomIds)).orderBy(asc(tables.id)).for("no key update");
      const now = inBoth.find((t) => t.id === tableId);
      const old = inBoth.find((t) => t.movedToTableId === tableId && t.hiddenAt);
      const room = bothRooms.find((r) => r.id === old?.roomId);
      if (!now || now.hiddenAt || !old || !room) return stale;
      if (room.hiddenAt) return { error: `${room.name} is hidden. Bring it back on the Rooms page first.` };
      const spots = await tx.select().from(zones).where(inArray(zones.tableId, [now.id, old.id])).orderBy(asc(zones.id)).for("no key update");
      const spotOf = new Map(spots.map((z) => [z.id, z]));
      const isOn = (zoneId: string | null, table: string) => spotOf.get(zoneId ?? "")?.tableId === table;
      await lockBatchesOnTables(tx, [now.id, old.id]);

      const everOn = await tx.selectDistinct({ id: events.batchId }).from(events).where(inArray(events.zoneId, spots.filter((z) => z.tableId === now.id).map((z) => z.id)));
      const undone: ActiveEvent[] = [];
      const names: string[] = [];
      const inTheWay: string[] = [];
      const wereSplit: string[] = [];
      for (const { id } of everOn.sort((a, b) => (a.id < b.id ? -1 : 1))) {
        const batch = await lockBatch(tx, id, { allowSplit: true });
        if (batch.error !== undefined) continue;
        const moves = batch.own.filter((e) => e.type === "moved");
        // The move it got with the table: from its zone on the old one to the same zone here.
        const along = moves.find((m, i) => isOn(m.zoneId, now.id) && isOn(moves[i - 1]?.zoneId ?? null, old.id) && spotOf.get(m.zoneId!)!.label === spotOf.get(moves[i - 1].zoneId!)!.label);
        const isGone = batch.own.some((e) => e.type === "archived" || e.type === "split");
        const last = moves.filter((m) => m !== along).at(-1);
        if (along && batch.own.some((e) => e.type === "split")) wereSplit.push(await batchName(tx, id));
        else if (!isGone && isOn(last?.zoneId ?? null, now.id)) inTheWay.push(await batchName(tx, id));
        else if (along) {
          undone.push(along);
          names.push(await batchName(tx, id));
        }
      }
      if (wereSplit.length > 0) return { error: `${namesOf(wereSplit)} ${wereSplit.length === 1 ? "was" : "were"} split since, so the table's move can't be taken back. Move the table back with a date instead.` };
      if (inTheWay.length > 0) return { error: `${namesOf(inTheWay)} ${inTheWay.length === 1 ? "was" : "were"} put on ${now.name} or moved between its zones since. Move the table back with a date instead.` };
      const sameName = inBoth.find((t) => t.roomId === room.id && !t.hiddenAt && t.name.toLowerCase() === old.name.toLowerCase());
      if (sameName) return { error: `${room.name} has another table named "${sameName.name}" now. Rename that one first.` };

      const text = [
        `${old.name} goes back to ${room.name}, as if it never moved.`,
        undone.length > 0
          ? `${batchCount(undone.length)} ${undone.length === 1 ? "loses the move" : "lose the move"} that came with it: ${names.sort((a, b) => a.localeCompare(b, "en", { numeric: true })).join(", ")}. Later moves stay, and those days use ${room.name}'s readings.`
          : "No batch came along with it.",
      ];
      if (feedingNow(await feedingRows(tx, [now.id])).get(now.id)?.reservoirId || (await programsOn(tx, now.id)).length > 0) {
        text.push("Its reservoir and its feeding and IPM programs aren't carried along: pick them again there.");
      } else text.push("If it had a reservoir or a feeding or IPM program there before, pick those again.");
      const warning = text.join(" ");
      if (warning !== String(formData.get("acceptedWarning") ?? "")) return { warning };

      // From the first day it stood here, or today for a table nothing came along with.
      const firstDay = undone.map((m) => dayIn(timeZone, m.occurredAt)).sort()[0] ?? dayIn(timeZone, new Date());
      await endFeeding(tx, [now.id], firstDay);
      await endPrograms(tx, [now.id]);
      if (undone.length > 0) await insertVoids(tx, undone.map((move) => ({ ...move, reason: "The table's move was taken back." })));
      await tx.update(tables).set({ hiddenAt: null, movedToTableId: null }).where(eq(tables.id, old.id));
      await tx.update(tables).set({ hiddenAt: new Date(), movedToTableId: old.id }).where(eq(tables.id, now.id));
      return { ok: true };
    });
  } catch (err) {
    console.error("undoTableMove failed", err);
    return { error: "Couldn't take it back. Nothing was changed. Please try again." };
  }
  if (result.ok || result.isStale) refresh();
  return result;
}

/**
 * Moves several batches to one zone: a "moved" event for each, all or nothing.
 * Batches already in that zone on that date are skipped, and so are those that need their guessed
 * start date fixed first.
 */
export async function moveBatches(formData: FormData): Promise<MoveBatchesState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  // Always locked in ID order, so two bulk moves can't each wait for a batch the other has.
  const batchIds = [
    ...new Set(formData.getAll("batchId").map((id) => String(id).toLowerCase())),
  ].sort();
  const fields = readMoveFields(formData);

  if (batchIds.length === 0) return { error: "Tick at least one batch." };
  if (fields.error !== undefined) return { error: fields.error };

  let result: MoveBatchesState;
  try {
    result = await db.transaction((tx) => once(tx, formData, (r) => r.saved !== undefined, async (): Promise<MoveBatchesState> => {
      const badZone = await zoneError(tx, [fields.zoneId]);
      if (badZone) return { error: badZone };
      const moves = [];
      const needStartFix: { id: string; name: string }[] = [];
      let skipped = 0;
      for (const batchId of batchIds) {
        const move = await prepareMove(tx, batchId, fields);
        if (move.error !== undefined) {
          const name = await batchName(tx, batchId);
          // An archived batch drops off the list once it loads again, so the grower can tick again.
          if (move.error === ARCHIVED_ERROR) {
            return {
              error: `Nothing was moved. ${name} was archived since this page loaded, so it's off the list now. Check the ticks and save again.`,
              isStale: true,
            };
          }
          return { error: `Nothing was moved. ${name}: ${move.error}` };
        }
        if (move.needsStartFix) {
          needStartFix.push({ id: batchId, name: await batchName(tx, batchId) });
        } else if (move.isAlreadyThere) skipped++;
        else moves.push(move);
      }
      needStartFix.sort(byName);
      if (moves.length === 0 && needStartFix.length > 0) {
        const others =
          skipped > 0 ? ` ${batchCount(skipped)} ${skipped === 1 ? "was" : "were"} already there.` : "";
        return { error: `Nothing was moved.${others}`, needStartFix };
      }
      if (moves.length === 0) {
        return { error: "Every ticked batch was already in that zone on that date." };
      }

      const saved = await saveMoves(tx, moves, fields, "moveSeveral");
      if (saved.askHarvest) return { askHarvest: saved.askHarvest };
      if (saved.error !== undefined) return { error: saved.error };
      return {
        needStartFix,
        saved: {
          moved: moves.length,
          harvested: saved.harvested,
          isWeighed: saved.harvested > 0 && fields.harvestGrams !== null,
          plants: plantTotal(moves),
          skipped,
          withLaterMove: moves.filter((m) => m.hasLaterMove).length,
          withMovedStart: moves.filter((m) => m.movedStart.length > 0).length,
          startMovedTo: moves.flatMap((m) => m.movedStart).at(0)?.occurredAt,
        },
      };
    }));
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("moveBatches failed", err);
    return { error: "Couldn't save the moves. Nothing was moved. Please try again." };
  }

  if (result.saved || result.isStale) refresh();
  return result;
}

export type FlipBatchesState = {
  error?: string;
  /** Not saved: the order looks wrong. Send this back as acceptedWarning to save anyway. */
  warning?: string;
  saved?: { flipped: number; plants: number; alreadyFlipped: number; noPlants: number };
};

/**
 * Flips the ticked batches of a run on one day (T15): one "flipped" event each, all or nothing.
 * Batches in flower already are skipped, so two phones can't flip one twice, and so are those with
 * no plants left. Asks first if one never went to veg.
 */
export async function flipBatches(formData: FormData): Promise<FlipBatchesState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const runId = String(formData.get("runId") ?? "").toLowerCase();
  // Always locked in ID order, like moveBatches, so two bulk saves can't wait on each other.
  const batchIds = [
    ...new Set(formData.getAll("batchId").map((id) => String(id).toLowerCase())),
  ].sort();
  const day = String(formData.get("date") ?? "");
  const timeZone = String(formData.get("timeZone") ?? "");
  const notes = String(formData.get("notes") ?? "").trim();
  const acceptedWarning = String(formData.get("acceptedWarning") ?? "");
  const { occurredAt: pickedAt, error: dateError } = pickedTime(day, timeZone);

  if (!runId) return { error: "Pick a run." };
  if (batchIds.length === 0) return { error: "Tick at least one batch." };
  if (dateError !== undefined) return { error: dateError };
  if (notes.length > MAX_NOTES_LENGTH) {
    return { error: `Notes can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }

  // Set if a batch isn't how the page showed it, so the page is loaded again.
  let isStale = false;
  let result: FlipBatchesState;
  try {
    result = await db.transaction(async (tx): Promise<FlipBatchesState> => {
      // The strains first, then the run, then the batches. A strain can't become an autoflower halfway.
      const flipped = await tx.selectDistinct({ id: batches.phenoId }).from(batches).where(inArray(batches.id, batchIds));
      await lockStrainsOf(tx, flipped.map((p) => p.id));
      const kinds = await tx
        .select({ phenoId: phenos.id, isAutoflower: strains.isAutoflower })
        .from(phenos)
        .innerJoin(strains, eq(phenos.strainId, strains.id))
        .where(inArray(phenos.id, flipped.map((p) => p.id)));
      const isAutoflower = new Map(kinds.map((k) => [k.phenoId, k.isAutoflower]));
      const [run] = await tx.select().from(runs).where(eq(runs.id, runId)).for("no key update");
      if (!run) return { error: "That run doesn't exist any more. Nothing was flipped." };

      const names = await batchNames(tx, batchIds);
      const refuse = (batchId: string, reason: string) => ({
        error: `Nothing was flipped. ${names.get(batchId) ?? "One of the batches"}: ${reason}`,
      });
      const flips: { batchId: string; occurredAt: Date; plantCount: number }[] = [];
      const warnings: { name: string; warning: string }[] = [];
      let alreadyFlipped = 0;
      let noPlants = 0;

      for (const batchId of batchIds) {
        const batch = await lockBatch(tx, batchId);
        if (batch.error !== undefined) {
          isStale = true;
          return refuse(batchId, batch.error);
        }
        if (batch.runId !== runId) {
          isStale = true;
          return refuse(batchId, "it isn't in this run any more. The page is up to date again, so check the ticks before you save.");
        }
        const isAuto = isAutoflower.get(batch.phenoId);
        if (isAuto === undefined) {
          isStale = true;
          return refuse(batchId, "it was changed to another strain just now. Please try again.");
        }
        const status = batchStatus(batch.startingPlantCount, batch.logged);
        const check = flipCheck({ ...status, isAutoflower: isAuto });
        if (check !== "flip") isStale = true;
        if (check === "autoflower") {
          return refuse(batchId, "it's an autoflower, so it isn't flipped. It gets Started flowering by itself.");
        }
        if (check === "archived") return refuse(batchId, "it's archived now.");
        if (check === "already flipped") {
          alreadyFlipped++;
          continue;
        }
        if (check === "no plants") {
          noPlants++;
          continue;
        }

        const placed = placeAmong(batch.logged, batch.splitAt, { day, timeZone, pickedAt, what: "flip" });
        if (placed.error !== undefined) return refuse(batchId, `${placed.error} Untick it, or pick another date.`);
        // The stage it's in now started later: another stage event comes after the flip, or a guessed
        // start would have to move back for it.
        if (placed.movedStart.length > 0 || placed.after.some((e) => changesStage(e.type))) {
          const stageStart = batch.logged.findLast((e) => changesStage(e.type) || isStart(e.type))!;
          return refuse(
            batchId,
            beforeStageError(
              status.stage,
              formatCalendarDay(dayIn(timeZone, stageStart.occurredAt)),
              stageStart.isEstimated,
            ),
          );
        }
        const warning = orderWarning(
          "flipped",
          stepsFor(false),
          batch.logged.map((e) => e.type),
          placed.before.map((e) => e.type),
        );
        if (warning) warnings.push({ name: names.get(batchId) ?? "", warning });
        flips.push({ batchId, occurredAt: placed.occurredAt, plantCount: status.plantCount });
      }

      if (flips.length === 0) {
        return {
          error:
            noPlants === 0
              ? "Every ticked batch is in flower already. Nothing was saved."
              : "Every ticked batch is in flower already or has no plants left. Nothing was saved.",
        };
      }
      const warning = groupedWarning(warnings);
      if (warning && warning !== acceptedWarning) return { warning };

      await tx.insert(events).values(
        flips.map(({ batchId, occurredAt }) => ({
          id: crypto.randomUUID(),
          type: "flipped" as const,
          occurredAt,
          batchId,
          userId: DEFAULT_USER_ID,
          notes: notes || null,
          // The real clock, not now(), which is from before any wait for the locks above.
          createdAt: sql`clock_timestamp()`,
        })),
      );
      return { saved: { flipped: flips.length, plants: plantTotal(flips), alreadyFlipped, noPlants } };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("flipBatches failed", err);
    return { error: "Couldn't save the flip. Nothing was flipped. Please try again." };
  }

  if (result.saved || isStale) refresh();
  return result;
}

export type TickTaskState = {
  error?: string;
  /** The ticks saved, to take them back with undoTicks. Batches ticked already are skipped. */
  saved?: { eventIds: string[]; alreadyTicked: number };
};

/**
 * Ticks a one-time task of a run's schedule on the ticked batches (T18): one "task" event each, done
 * or skipped, all or nothing. Checks again that each batch is in the run, the run still has that task,
 * and the batch is in the stage it's for.
 */
export async function tickTask(formData: FormData): Promise<TickTaskState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const runId = String(formData.get("runId") ?? "").toLowerCase();
  const taskId = String(formData.get("taskId") ?? "").toLowerCase();
  const batchIds = [
    ...new Set(formData.getAll("batchId").map((id) => String(id).toLowerCase())),
  ].sort();
  const isSkipped = formData.get("skipped") === "on";
  // From Past tasks, where a batch can be in a later stage by now.
  const isLate = formData.get("late") === "on";
  const day = String(formData.get("date") ?? "");
  const timeZone = String(formData.get("timeZone") ?? "");
  const notes = String(formData.get("notes") ?? "").trim();
  const { occurredAt: pickedAt, error: dateError } = pickedTime(day, timeZone);

  if (!runId || !taskId) return { error: "Pick a task." };
  if (batchIds.length === 0) return { error: "Tick at least one batch." };
  if (dateError !== undefined) return { error: dateError };
  if (notes.length > MAX_NOTES_LENGTH) {
    return { error: `Notes can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }

  let result: TickTaskState;
  try {
    result = await db.transaction(async (tx): Promise<TickTaskState> => {
      // The schedule, then the run, then the batches in ID order, like every save on them.
      const [found] = await tx
        .select({ task: scheduleTasks, scheduleId: schedules.id })
        .from(scheduleTasks)
        .innerJoin(schedules, eq(scheduleTasks.scheduleId, schedules.id))
        .where(eq(scheduleTasks.id, taskId))
        .for("share", { of: schedules });
      const [run] = await tx.select().from(runs).where(eq(runs.id, runId)).for("no key update");
      // Read again: it may have been changed while this waited for the lock.
      const [task] = await tx.select().from(scheduleTasks).where(eq(scheduleTasks.id, taskId));
      if (!found || !task || task.removedAt || task.everyDays !== null || !run || run.scheduleId !== found.scheduleId) {
        return { error: "The schedule was changed, so nothing was saved. The page is up to date again." };
      }
      const names = await batchNames(tx, batchIds);
      const refuse = (batchId: string, reason: string) => ({
        error: `Nothing was saved. ${names.get(batchId) ?? "One of the batches"}: ${reason}`,
      });

      const ticks: { id: string; batchId: string; occurredAt: Date }[] = [];
      let alreadyTicked = 0;
      for (const batchId of batchIds) {
        const batch = await lockBatch(tx, batchId);
        if (batch.error !== undefined) return refuse(batchId, batch.error);
        if (batch.runId !== runId) return refuse(batchId, "it isn't in this run any more.");
        const [kind] = await tx
          .select({ isMother: batches.isMother, isAutoflower: strains.isAutoflower })
          .from(batches)
          .innerJoin(phenos, eq(batches.phenoId, phenos.id))
          .innerJoin(strains, eq(phenos.strainId, strains.id))
          .where(eq(batches.id, batchId));
        const status = batchStatus(batch.startingPlantCount, batch.logged);
        // Before the harvest (T240) it only has to be growing. When it's due is the page's work.
        const from = task.countsFrom === "harvest" ? (kind.isAutoflower ? "sown" : "flower") : task.countsFrom;
        // Missed, and ticked later (T257): the picked day decides which veg or flower it was for, also
        // for a plant that's in its second flower now.
        const start = isLate ? undefined : countStart(from, { ...status, ...kind, history: batch.logged }, timeZone);
        const past = isLate
          ? periodsOf(from, { ...kind, startingPlantCount: batch.startingPlantCount, history: batch.logged }, timeZone)
          : undefined;
        const period = past?.find((p) => day >= p.dayOne && (!p.endDay || day < p.endDay));
        if (!start && !period) {
          const last = past?.at(-1);
          return refuse(
            batchId,
            last?.endDay
              ? `this task was for ${formatCalendarDay(last.dayOne)} until ${formatCalendarDay(last.endDay)}. Pick a day in between.`
              : "this task isn't for it any more, e.g. it's in another stage now.",
          );
        }
        const ticksUntil = period?.ticksUntil;
        if (tickOf(taskId, ticksUntil ? batch.logged.filter((e) => e.occurredAt < ticksUntil) : batch.logged, start ? start.ticksFrom : period?.ticksFrom)) {
          alreadyTicked++;
          continue;
        }
        const startDay = start ? dayIn(timeZone, start.startedAt) : day;
        if (day < startDay) {
          return refuse(batchId, `its day 1 is ${formatCalendarDay(startDay)}. Pick a later date.`);
        }
        const placed = placeAmong(batch.logged, batch.splitAt, { day, timeZone, pickedAt, what: "task" });
        if (placed.error !== undefined) return refuse(batchId, placed.error);
        ticks.push({ id: crypto.randomUUID(), batchId, occurredAt: placed.occurredAt });
      }
      if (ticks.length > 0) {
        await tx.insert(events).values(
          ticks.map((t) => ({
            ...t,
            type: "task" as const,
            userId: DEFAULT_USER_ID,
            scheduleTaskId: taskId,
            taskName: task.name,
            taskSkipped: isSkipped,
            // One event is both the tick and the training (T27).
            detail: isSkipped ? null : task.training,
            notes: notes || null,
            // The real clock, not now(), which is from before any wait for the locks above.
            createdAt: sql`clock_timestamp()`,
          })),
        );
      }
      return { saved: { eventIds: ticks.map((t) => t.id), alreadyTicked } };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("tickTask failed", err);
    return { error: "Couldn't save the task. Nothing was saved. Please try again." };
  }
  // Also after a refusal, since the page was out of date.
  refresh();
  return result;
}

/** Takes ticks of a task back by voiding them, all or nothing. Ones taken back already are left alone. */
export async function undoTicks(eventIds: string[]): Promise<VoidState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const ids = new Set((Array.isArray(eventIds) ? eventIds : []).map(String));
  if (ids.size === 0) return { error: "Pick a task." };
  let result: VoidState;
  try {
    result = await db.transaction(async (tx): Promise<VoidState> => {
      const rows = await tx
        .select({ batchId: events.batchId })
        .from(events)
        .where(and(inArray(events.id, [...ids]), eq(events.type, "task")));
      const batchIds = [...new Set(rows.map((r) => r.batchId))].sort();
      if (batchIds.length === 0) return { ok: true };
      await tx
        .select({ id: batches.id })
        .from(batches)
        .where(inArray(batches.id, batchIds))
        .orderBy(asc(batches.id))
        .for("update");
      const own = (await readActiveEvents(tx, ...batchIds)).filter((e) => e.type === "task" && ids.has(e.id));
      for (const e of own) {
        if (followable(e) && (await followUpsOn(tx, e)).length > 0) {
          return { error: `Nothing was undone. ${await batchName(tx, e.batchId)}: ${followedError("training")}` };
        }
      }
      if (own.length > 0) await insertVoids(tx, own.map((e) => ({ ...e, reason: null })));
      return { ok: true };
    });
  } catch (err) {
    console.error("undoTicks failed", err);
    return { error: "Couldn't undo it. Nothing was changed. Please try again." };
  }
  refresh();
  return result;
}

/**
 * Harvests several batches on one day (T91): a "harvested" event for each, all or nothing, without
 * a weight, which is added on the weighing screen later. Batches that were harvested already are
 * skipped, so two phones can't harvest one twice, and so are those with no plants left.
 */
export async function harvestBatches(formData: FormData): Promise<HarvestBatchesState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  // Always locked in ID order, like moveBatches, so two bulk saves can't wait on each other.
  const batchIds = [
    ...new Set(formData.getAll("batchId").map((id) => String(id).toLowerCase())),
  ].sort();
  const day = String(formData.get("date") ?? "");
  const timeZone = String(formData.get("timeZone") ?? "");
  const notes = String(formData.get("notes") ?? "").trim();
  const { occurredAt: pickedAt, error: dateError } = pickedTime(day, timeZone);

  if (batchIds.length === 0) return { error: "Tick at least one batch." };
  if (dateError !== undefined) return { error: dateError };
  if (notes.length > MAX_NOTES_LENGTH) {
    return { error: `Notes can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }

  // Set if a batch isn't how the page showed it, so the list is loaded again.
  let isStale = false;
  let result: HarvestBatchesState;
  try {
    result = await db.transaction(async (tx): Promise<HarvestBatchesState> => {
      const refuse = async (batchId: string, reason: string) => ({
        error: `Nothing was harvested. ${await batchName(tx, batchId)}: ${reason}`,
      });
      const harvests: { batchId: string; occurredAt: Date; plantCount: number }[] = [];
      let alreadyHarvested = 0;
      let noPlants = 0;

      for (const batchId of batchIds) {
        const batch = await lockBatch(tx, batchId);
        if (batch.error !== undefined) {
          isStale = true;
          return refuse(batchId, batch.error);
        }
        const status = batchStatus(batch.startingPlantCount, batch.logged);
        const check = harvestCheck(status);
        if (check !== "harvest") isStale = true;
        if (check === "not in flower") {
          return refuse(batchId, "it's not in flower any more. The list is up to date again, so check the ticks before you save.");
        }
        if (check === "already harvested") {
          alreadyHarvested++;
          continue;
        }
        if (check === "no plants") {
          noPlants++;
          continue;
        }

        const placed = placeAmong(batch.logged, batch.splitAt, {
          day,
          timeZone,
          pickedAt,
          what: "harvest",
        });
        if (placed.error !== undefined) return refuse(batchId, placed.error);
        // It's in flower now, so a later stage event is the one that started it, or one before
        // that. This also means a guessed start never has to move back for a harvest.
        if (placed.after.some((e) => changesStage(e.type))) {
          const flower = batch.logged.findLast((e) => changesStage(e.type))!;
          return refuse(
            batchId,
            beforeFlowerError(formatCalendarDay(dayIn(timeZone, flower.occurredAt)), flower.isEstimated),
          );
        }
        harvests.push({
          batchId,
          occurredAt: placed.occurredAt,
          plantCount: status.plantCount,
        });
      }

      if (harvests.length === 0) {
        return {
          error:
            noPlants === 0
              ? "Every ticked batch was already harvested. Nothing was saved."
              : "Every ticked batch was already harvested or has no plants left. Nothing was saved.",
        };
      }
      await tx.insert(events).values(
        harvests.map(({ batchId, occurredAt }) => ({
          id: crypto.randomUUID(),
          type: harvestTypeOf(formData),
          occurredAt,
          batchId,
          userId: DEFAULT_USER_ID,
          notes: notes || null,
          // The real clock, not now(), which is from before any wait for the locks above.
          createdAt: sql`clock_timestamp()`,
        })),
      );
      return {
        saved: {
          harvested: harvests.length,
          plants: plantTotal(harvests),
          alreadyHarvested,
          noPlants,
          batchIds: harvests.map((h) => h.batchId),
        },
      };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("harvestBatches failed", err);
    return { error: "Couldn't save the harvest. Nothing was harvested. Please try again." };
  }

  if (result.saved || isStale) refresh();
  return result;
}

/**
 * Asks before something only seen or done, e.g. a note or a height, moves a guessed start back, since a comment isn't expected to change a
 * plant's age. Names the day, so picking another early day asks again.
 */
function noteWarning(day: string, movedStart: Replacement[], what: string): string | undefined {
  if (movedStart.length === 0) return undefined;
  if (movedStart.some(isUnknownStart)) {
    return `This batch's start date isn't known, and ${formatCalendarDay(day)} is before its first entry. The start would move back to fit the ${what}.`;
  }
  return `${formatCalendarDay(day)} is before this batch's start date, which is only a guess. The start would move back to fit the ${what}, and day counts from it would change.`;
}

/** What the harvest is for, from the form (T127): to dry, or for the freezer. */
const harvestTypeOf = (formData: FormData) => (formData.get("harvestFor") === "frozen" ? ("frozen" as const) : ("harvested" as const));

/** What logEvent takes, next to the stage events. */
const LOGGED_HERE = ["loss", "note", "herm", "height", "first_pistils", "sprouted", "rating", "problem", "training", "smoke_review", "jar", "mother_start", ...BREEDING_EVENTS, ...DRY_WEIGHTS, ...EXTRACTS] as const;
const isLoggedHere = (type: unknown): type is (typeof LOGGED_HERE)[number] =>
  LOGGED_HERE.some((t) => t === type);

/** Why the weighing screen won't take a batch: it already has this event, maybe from another phone. */
function alreadyWeighedError(
  done: Pick<ActiveEvent, "type" | "occurredAt" | "weightGrams">,
  timeZone: string,
): string {
  const what = isHarvest(done.type) ? "harvested" : "logged as dry";
  const date = formatCalendarDay(dayIn(timeZone, done.occurredAt));
  const weight = done.weightGrams === null ? "with no weight" : `at ${formatGrams(done.weightGrams)}`;
  return `Already ${what} on ${date}, ${weight}. To change it, use Fix a mistake on the batch's page.`;
}

/**
 * Logs that a batch grown from seed came up (T50), and any other batches ticked along with it, e.g.
 * from the same pop, all or nothing. A batch has it once.
 */
async function logSprouted(
  tx: Transaction,
  { batchIds, day, timeZone, pickedAt, notes, acceptedWarning }: {
    batchIds: string[];
    day: string;
    timeZone: string;
    pickedAt: Date;
    notes: string | null;
    acceptedWarning: string;
  },
): Promise<LogEventState> {
  const names = await batchNames(tx, batchIds);
  const refuse = (batchId: string, reason: string, isStale = false) => ({
    error:
      batchIds.length === 1
        ? reason
        : `Nothing was saved. ${names.get(batchId) ?? "One of the batches"}: ${reason}`,
    isStale,
  });
  const placed: { batchId: string; occurredAt: Date; movedStart: Replacement[] }[] = [];
  const warnings: { name: string; warning: string }[] = [];
  // Always locked in ID order, like moveBatches, so two bulk saves can't wait on each other.
  for (const batchId of batchIds.toSorted()) {
    const place = await placeEvent(tx, { batchId, day, timeZone, pickedAt, what: observationName("sprouted") });
    if (place.error !== undefined) return refuse(batchId, place.error);
    if (!place.logged.some((e) => e.type === "sown")) {
      return refuse(batchId, "Only batches that started from seed can sprout.");
    }
    const done = place.logged.find((e) => e.type === "sprouted");
    if (done) {
      const on = formatCalendarDay(dayIn(timeZone, done.occurredAt));
      return refuse(
        batchId,
        `It already sprouted on ${on}. To change that, use Fix a mistake on the batch's page.`,
        true,
      );
    }
    const warning = [noteWarning(day, place.movedStart, observationName("sprouted")), sproutWarning(place.before)]
      .filter(Boolean)
      .join(" ");
    if (warning) warnings.push({ name: names.get(batchId) ?? "One of the batches", warning });
    placed.push({ batchId, occurredAt: place.occurredAt, movedStart: place.movedStart });
  }
  const warning = batchIds.length === 1 ? warnings.at(0)?.warning : groupedWarning(warnings);
  if (warning && warning !== acceptedWarning) return { warning };

  await replaceInBatches(tx, placed.map((p) => p.movedStart));
  await tx.insert(events).values(
    placed.map(({ batchId, occurredAt }) => ({
      id: crypto.randomUUID(),
      type: "sprouted" as const,
      occurredAt,
      batchId,
      userId: DEFAULT_USER_ID,
      notes,
      // The real clock, not now(), which is from before any wait for the locks above.
      createdAt: sql`clock_timestamp()`,
    })),
  );
  return { ok: true, startMovedTo: placed.find((p) => p.movedStart.length > 0)?.movedStart[0].occurredAt };
}

/**
 * Saves a stage event (rooted, to veg, flip, …), a loss, a plain note, or something seen or measured,
 * like a height. Asks first if the order looks wrong, if a note would move a guessed start, or if a
 * height is far from another one that day.
 */
export async function logEvent(formData: FormData): Promise<LogEventState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const pickedBatchId = String(formData.get("batchId") ?? "");
  const type = formData.get("type") === "harvested" ? harvestTypeOf(formData) : formData.get("type");
  const day = String(formData.get("date") ?? "");
  const timeZone = String(formData.get("timeZone") ?? "");
  const notes = String(formData.get("notes") ?? "").replaceAll("\r\n", "\n").trim();
  const acceptedWarning = String(formData.get("acceptedWarning") ?? "");
  const tagIds = type === "note" ? readTagIds(formData) : [];
  const lossCount = type === "loss" ? Number(formData.get("lossCount")) : null;
  const weight = isWeightType(type) ? parseWeight(String(formData.get("weight") ?? "")) : undefined;
  // From the weighing screen (/weigh): the weight is needed, and only the batch's first harvest or
  // dry done is taken, so two phones can't weigh the same batch twice.
  const isWeighScreen = formData.get("weighScreen") === "on";
  const seenCount = Number(formData.get("seenCount") ?? 0);
  const height = type === "height" ? parseHeight(String(formData.get("height") ?? "")) : undefined;
  // A rating form can hold several, and each is saved as an event of its own (T26, T116).
  const seen = readSeen(type, (name) => String(formData.get(name) ?? ""));
  // A weight after the harvest, or how a dry done was judged (T88, T81, T89).
  const dry = isExtract(type) ? readExtract(type, (name) => String(formData.get(name) ?? "")) : readDry(type, (name) => String(formData.get(name) ?? ""));
  const smoke = type === "smoke_review" ? readSmoke(formData) : undefined;
  // Who the father is, or how much pollen (T118, T119).
  const breeding = readBreeding(type, (name) => String(formData.get(name) ?? ""));
  // Several at once: every jar opened, and the humidity of each (T314).
  const jars = type === "jar" ? readJars(formData) : undefined;
  // Training only: it never waits for a response (T27).
  const needsNoResponse = type === "training" && formData.get("noResponse") === "on";
  // From one plant's page: what was seen is about that one (T113).
  const plantId = type === "note" || type === "herm" || type === "problem" ? String(formData.get("plantId") ?? "") : "";
  const [heightAnswer, answeredId] = String(formData.get("heightAnswer") ?? "").split(":");
  // Sprouted only: other batches of its seed pop, ticked in the form.
  const alsoBatchIds = type === "sprouted" ? formData.getAll("alsoBatchId").map(String) : [];
  const { occurredAt: pickedAt, error: dateError } = pickedTime(day, timeZone);

  if (!pickedBatchId) return { error: "Pick a batch." };
  if (!isLoggedHere(type) && !isStep(type)) return { error: "Pick an event." };
  if (![pickedBatchId, ...alsoBatchIds].every(isId)) return { error: "That batch doesn't exist." };
  if (plantId && !isId(plantId)) return { error: "That plant doesn't exist." };
  if (height?.error !== undefined) return { error: height.error };
  if (seen.error !== undefined) return { error: seen.error };
  if (dry.error !== undefined) return { error: dry.error };
  if (smoke?.error !== undefined) return { error: smoke.error };
  if (jars?.error !== undefined) return { error: jars.error };
  if (breeding.error !== undefined) return { error: breeding.error };
  if (lossCount !== null && (!Number.isInteger(lossCount) || lossCount < 1)) {
    return { error: "Plants lost must be a whole number of 1 or more." };
  }
  if (weight?.error !== undefined) return { error: weight.error };
  const weightGrams = weight?.grams ?? null;
  if (isWeighScreen && weightGrams === null) return { error: "Type the weight in grams." };
  const weighed = isWeightType(type)
    ? readWeighedAs(type, weightGrams, formData.get("weighedAs"))
    : { weighedAs: null };
  if (weighed.error !== undefined) return { error: weighed.error };
  if (dateError !== undefined) return { error: dateError };
  if (type === "note" && !notes) return { error: "Write something in the note." };
  if (notes.length > MAX_NOTES_LENGTH) {
    return { error: `Notes can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }

  let result: LogEventState;
  try {
    result = await db.transaction((tx) => once(tx, formData, isOk, async (): Promise<LogEventState> => {
      if (type === "sprouted") {
        return logSprouted(tx, {
          batchIds: [...new Set([pickedBatchId, ...alsoBatchIds])],
          day,
          timeZone,
          pickedAt,
          notes: notes || null,
          acceptedWarning,
        });
      }
      const what = observationName(type);
      const batchId = BEFORE_SPLIT.includes(type) && !plantId ? await batchOnDay(tx, pickedBatchId, day, timeZone) : pickedBatchId;
      const isBeforeSplit = batchId !== pickedBatchId;
      const placed = await placeEvent(tx, {
        batchId,
        day,
        timeZone,
        pickedAt,
        what,
        // An archived batch stopped being a mother, so it can't become one.
        allowArchived: isObservation(type) && type !== "mother_start",
        allowSplit: isBeforeSplit,
      });
      if (placed.error !== undefined) return { error: placed.error };
      if (plantId) {
        const { error } = await lockPlants(tx, [{ id: plantId, batchId, isGone: false }]);
        if (error) return { error };
      }
      const { phenoId, startingPlantCount, occurredAt, movedStart, own, logged, before, after } = placed;

      // The form hides these before flower, but it can be open since before a flip was undone.
      if (
        seen.value.some((s) => type === "rating" && s.aspect && FLOWER_ASPECTS.includes(s.aspect)) &&
        !logged.some((e) => e.type === "flipped" || e.type === "flowering")
      ) {
        return { error: "It hasn't been in flower yet, so it can't be rated on frost, density, stacking or trichomes." };
      }

      if (lossCount !== null) {
        // Counts every loss, even ones dated after this one, so the total can't go below 0.
        const { plantCount } = batchStatus(startingPlantCount, logged);
        if (lossCount > plantCount) {
          return {
            error:
              plantCount === 0
                ? "This batch has no plants left."
                : `This batch only has ${plantCount} ${plantCount === 1 ? "plant" : "plants"} left.`,
          };
        }
      }

      const tagError = await checkTags(tx, tagIds);
      if (tagError) return { error: tagError };
      if (isAfterHarvest(type)) {
        const blocker = beforeHarvestError(logged, day, timeZone) ?? unfilledError(jars?.value ?? [], logged, day, timeZone);
        // Emptied before something that's already logged on that jar (T325).
        const emptied = (jars?.value ?? []).filter((j) => j.aspect === "emptied").map((j) => ({ ...j, type: "jar" as const, occurredAt }));
        const strandedJar = !blocker && emptied.length > 0 && strandedJarError([...logged, ...emptied], timeZone);
        if (strandedJar) return { error: strandedJar };
        if (blocker) return { error: blocker };
      }
      if (isExtract(type)) {
        const blocker = beforeCutError(logged, day, timeZone);
        if (blocker) return { error: blocker };
      }
      if (isObservation(type)) {
        const warning = [
          isBeforeSplit && "That day is before the batch was split off, so every batch from that split shows it.",
          noteWarning(day, movedStart, what),
          isDryWeight(type) && heavierWarning(logged, startingPlantCount, type, dry.value),
        ]
          .filter(Boolean)
          .join(" ");
        if (warning && warning !== acceptedWarning) return { warning };
      }

      if (type === "mother_start") {
        // Read after the lock on the batch. The tag alone decides if it's a mother (T63).
        const [batch] = await tx.select({ isMother: batches.isMother }).from(batches).where(eq(batches.id, pickedBatchId));
        if (!batch.isMother) return { error: "This batch isn't tagged as a mother. Tick Mother with Edit first." };
        if (logged.some((e) => e.type === type && dayIn(timeZone, e.occurredAt) === day)) {
          return { error: "That day is logged already." };
        }
      }

      if (breeding.value.cross) {
        const blocker = await crossError(tx, breeding.value.cross, { motherPhenoId: phenoId, day, timeZone });
        if (blocker) return { error: blocker };
      }

      if (type === "first_pistils") {
        if (await readIsAutoflower(tx, phenoId)) {
          return { error: "Autoflowers log their first pistils as Started flowering." };
        }
        const blocker = pistilsBlocker(logged, day, timeZone);
        if (blocker) return { error: blocker };
      }

      if (height) {
        const clash = heightClash(logged, height.cm, day, timeZone);
        if (clash && clash.id !== answeredId) {
          return {
            heightClash: {
              eventId: clash.id,
              heightCm: clash.heightCm!,
              isBeforeSplit: !own.some((e) => e.id === clash.id),
            },
          };
        }
        // Never saves a second height when the grower said to replace one.
        if (!clash && heightAnswer === "replace") {
          return { error: "Nothing was saved. The height or date changed since the question. Check them and save again." };
        }
        if (clash && heightAnswer === "replace") {
          const wrong = own.find((e) => e.id === clash.id);
          if (!wrong) return { error: "That height is from before the split. Fix it on the batch it was logged on." };
          const added: ReturnType<typeof notesWith> = notes ? notesWith(wrong, notes) : { notes: wrong.notes };
          if (added.error !== undefined) return { error: added.error };
          await replaceEvents(tx, batchId, [
            { ...wrong, heightCm: height.cm, notes: added.notes, reason: null, keepsCreatedAt: true },
          ]);
          return { ok: true };
        }
      }

      if (isWeighScreen && isWeightType(type)) {
        // A second harvest on purpose, or a batch that flowered again, has as many as the screen showed (T82).
        const same = logged.filter((e) => e.type === type || (isHarvest(type) && isHarvest(e.type)));
        const done = same.at(-1);
        if (done && same.length !== seenCount) return { error: alreadyWeighedError(done, timeZone), isStale: true };
      }

      if (isStep(type)) {
        // The screen said it was cut before, so it isn't asked about again.
        const loggedTypes = logged.map((e) => e.type).filter((t) => !(isWeighScreen && (t === type || (isHarvest(type) && isHarvest(t)))));
        if (type === "rooted" && !loggedTypes.includes("cloned")) {
          return { error: "Only batches that started as clones can be rooted." };
        }
        const isAutoflower = (await readIsAutoflower(tx, phenoId)) ?? false;
        const blocker = stepBlocker(type, isAutoflower);
        if (blocker) return { error: blocker };
        const warning = orderWarning(
          type,
          stepsFor(isAutoflower),
          loggedTypes,
          before.map((e) => e.type),
        );
        if (warning && warning !== acceptedWarning) return { warning };
      }

      await replaceEvents(tx, batchId, movedStart);
      const jarRows = jars && onlyShown(jars.value, formData.getAll("jar").map(String), logged, day, timeZone);
      const rows = (jarRows ?? seen.value).map((fields) => ({ ...fields, id: crypto.randomUUID() }));
      await tx.insert(events).values(
        rows.map((fields, i) => ({
          type,
          occurredAt,
          batchId,
          userId: DEFAULT_USER_ID,
          lossCount,
          weightGrams,
          // After the weight, since a jar has its own.
          ...fields,
          weighedAs: weighed.weighedAs,
          heightCm: height?.cm,
          ...dry.value,
          ...smoke?.value,
          ...(breeding.value.detail && { detail: breeding.value.detail }),
          // Only once, on the first of several ratings or jars.
          notes: i === 0 ? notes || null : null,
          // The real clock, not now(), which is from before any wait for the lock above.
          createdAt: sql`clock_timestamp()`,
        })),
      );
      await insertEventTags(tx, rows.map(({ id }) => ({ id, tagIds })));
      // About one plant of the batch (T113).
      if (plantId) await tx.insert(eventPlants).values(rows.map(({ id }) => ({ eventId: id, plantId })));
      await insertBreeding(tx, rows[0].id, breeding.value);
      if (needsNoResponse) {
        await tx.insert(events).values({
          id: crypto.randomUUID(),
          type: "follow_up",
          occurredAt,
          batchId,
          userId: DEFAULT_USER_ID,
          followsEventId: rows[0].id,
          createdAt: sql`clock_timestamp()`,
        });
      }

      return {
        ok: true,
        hasLaterStage: isStep(type) && after.some((e) => changesStage(e.type)),
        startMovedTo: movedStart.at(0)?.occurredAt,
      };
    }));
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("logEvent failed", err);
    return { error: `Couldn't save the ${type === "note" ? "note" : "event"}. Please try again.` };
  }

  // Also when the batch was weighed elsewhere, so its row shows as done.
  if (result.ok || result.isStale) refresh();
  return result;
}

/**
 * Answers trainings or problems (T27, T116), all or nothing: how the plants responded, that it needs no
 * response, or that a problem was dealt with. One event on each batch, all with the same answer, since
 * a room is topped or treated together. Each `item` is "batchId:eventId".
 */
export async function logFollowUps(formData: FormData): Promise<VoidState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const items = [...new Set(formData.getAll("item").map((i) => String(i).toLowerCase()))]
    .sort()
    .map((i) => i.split(":"));
  const kind = formData.get("kind") === "problem" ? "problem" : "training";
  const day = String(formData.get("date") ?? "");
  const timeZone = String(formData.get("timeZone") ?? "");
  const notes = String(formData.get("notes") ?? "").replaceAll("\r\n", "\n").trim();
  const response = kind === "training" ? readResponse((name) => String(formData.get(name) ?? "")) : { value: null };
  const { occurredAt: pickedAt, error: dateError } = pickedTime(day, timeZone);

  if (items.length === 0) return { error: "Tick at least one batch." };
  if (!items.every((i) => i.length === 2 && i.every(isId))) return { error: "That batch doesn't exist." };
  if (response.error !== undefined) return { error: response.error };
  if (dateError !== undefined) return { error: dateError };
  if (notes.length > MAX_NOTES_LENGTH) {
    return { error: `Notes can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }

  let result: VoidState;
  try {
    result = await db.transaction(async (tx): Promise<VoidState> => {
      // With the batches they were split from, where the training may be.
      await lockLines(tx, [...new Set(items.map(([batchId]) => batchId))]);
      const rows: (typeof events.$inferInsert)[] = [];
      for (const [batchId, eventId] of items) {
        const refuse = async (reason: string) => ({
          error: `${items.length > 1 ? `Nothing was saved. ${await batchName(tx, batchId)}: ` : ""}${reason}`,
        });
        const placed = await placeEvent(tx, {
          batchId, day, timeZone, pickedAt, what: "follow-up", allowArchived: true,
        });
        if (placed.error !== undefined) return refuse(placed.error);
        const target = placed.logged.find((e) => e.id === eventId);
        if (!target || followable(target) !== kind) return refuse(CHANGED_SINCE);
        const replaces = await readReplaces(tx, [...new Set(placed.logged.map((e) => e.batchId))]);
        const root = rootId(eventId, replaces);
        if (placed.logged.some((e) => e.followsEventId && rootId(e.followsEventId, replaces) === root)) {
          return refuse(
            kind === "training"
              ? "This training has a response already, maybe from another phone."
              : "This was marked as dealt with already, maybe on another phone.",
          );
        }
        const targetDay = dayIn(timeZone, target.occurredAt);
        if (day < targetDay) return refuse(`It was logged on ${formatCalendarDay(targetDay)}. Pick that day or later.`);
        rows.push({
          id: crypto.randomUUID(),
          type: "follow_up",
          occurredAt: placed.occurredAt,
          batchId,
          userId: DEFAULT_USER_ID,
          followsEventId: eventId,
          score: response.value,
          notes: notes || null,
        });
      }
      await tx.insert(events).values(rows.map((r) => ({ ...r, createdAt: sql`clock_timestamp()` })));
      return { ok: true };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("logFollowUps failed", err);
    return { error: "Couldn't save it. Nothing was saved. Please try again." };
  }

  if (result.ok) refresh();
  return result;
}

export type NoteBatchesState = {
  error?: string;
  /** The database failed, so it may be saved after all: the same IDs have to be sent again. */
  isUnsure?: boolean;
  /** Asks first: these batches' guessed start would move back to fit the note. */
  warning?: { key: string; day: string; batches: { id: string; name: string }[] };
  saved?: {
    /** The notes, to take them back with undoNotes. A batch can have several (T251). */
    eventIds: string[];
    batches: number;
    plants: number;
    /** How many batches' guessed start moved back. */
    movedStarts: number;
  };
};

/**
 * Logs the same note on several batches (T59), all or nothing, each like a note of its own. The form
 * sends an ID for each note (`note` is "batchId:noteId"), so a save whose reply got lost can be sent
 * again without a second note.
 */
export async function noteBatches(formData: FormData): Promise<NoteBatchesState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const tagIds = readTagIds(formData);
  return logOnBatches(formData, {
    type: "note",
    check: (tx) => checkTags(tx, tagIds),
    write: (tx, rows) => insertEventTags(tx, rows.map(({ id }) => ({ id, tagIds }))),
  });
}

/**
 * Logs one watering or feeding by hand on several batches (T117), or one, all or nothing: a `watered`
 * event on each, all pointing to the same watering. Sent and retried like noteBatches, with an ID for
 * the watering too.
 */
export async function waterBatches(formData: FormData): Promise<NoteBatchesState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const get = (name: string) => String(formData.get(name) ?? "");
  const wateringId = get("wateringId").toLowerCase();
  const recipeId = get("recipeId");
  if (!isId(wateringId) || (recipeId && !isId(recipeId))) return { error: "Reload the page and try again." };
  const read = readWatering(get);
  if (read.error !== undefined) return { error: read.error };
  const { amount, unit, measuredAs, ec, ph, runoffEc, runoffPh, runoffPercent } = read;
  return logOnBatches(formData, {
    type: "watered",
    wateringId,
    isLateFine: true,
    check: async (tx) => {
      if (!recipeId) return undefined;
      // One changed since the form opened is fine: that version is what the grower mixed.
      const [recipe] = await tx.select({ id: recipes.id }).from(recipes).where(eq(recipes.id, recipeId));
      return recipe ? undefined : "That recipe doesn't exist anymore. Nothing was saved.";
    },
    before: async (tx) => {
      await tx.insert(waterings).values({ id: wateringId, amount, unit, measuredAs, recipeId: recipeId || null, ec, ph, runoffEc, runoffPh, runoffPercent, userId: DEFAULT_USER_ID });
    },
  });
}

/**
 * Logs the same rating, problem or training on several batches (T251), all or nothing, like logEvent
 * does on one. Sent and retried like noteBatches, with enough IDs for each batch's events, since
 * every rated thing is an event of its own.
 */
export async function seeBatches(formData: FormData): Promise<NoteBatchesState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const type = (["rating", "problem", "training"] as const).find((t) => t === formData.get("type"));
  if (!type) return { error: "Pick what to log." };
  const seen = readSeen(type, (name) => String(formData.get(name) ?? ""));
  if (seen.error !== undefined) return { error: seen.error };
  return logOnBatches(formData, {
    type,
    seen: seen.value,
    needsNoResponse: type === "training" && formData.get("noResponse") === "on",
    growing: type === "training" ? "Log it on its own page, or untick it." : undefined,
    // Its own form doesn't show these before flower.
    needsFlower: seen.value.some((s) => s.aspect && FLOWER_ASPECTS.includes(s.aspect)),
    check: async () => undefined,
  });
}

/** Logs the same thing on every batch the form ticked: what noteBatches, waterBatches and seeBatches share. */
async function logOnBatches(
  formData: FormData,
  { type, seen = [{}], needsNoResponse = false, needsFlower = false, isLateFine = false, wateringId, growing = type === "watered" ? "Untick it." : undefined, check, before, write }: {
    type: "note" | "watered" | "rating" | "problem" | "training" | "task";
    /** What each batch gets: one event for each. Only the first has the notes. */
    seen?: Partial<SeenFields & { scheduleTaskId: string; taskName: string; taskSkipped: boolean }>[];
    /** A training that never waits for a response (T27): that's a follow-up of its own. */
    needsNoResponse?: boolean;
    /** Has a rating of something plants don't have before flower (FLOWER_ASPECTS). */
    needsFlower?: boolean;
    /** `growing` goes by how a batch was on that day, for one that was harvested since (T285). */
    isLateFine?: boolean;
    /** Only for batches that are growing, with what to do about one that isn't any more. */
    growing?: string;
    wateringId?: string;
    /** Refuses the save with what it returns. */
    check: (tx: Transaction) => Promise<string | undefined>;
    /** Run once it's sure to be saved, around the events. */
    before?: (tx: Transaction) => Promise<void>;
    write?: (tx: Transaction, rows: { id: string }[]) => Promise<void>;
  },
): Promise<NoteBatchesState> {
  const what = observationName(type);
  // "batchId:id", or "batchId:id1:id2:…" where a batch can get several events. The first says if it's saved.
  const idCount = seen.length + (needsNoResponse ? 1 : 0);
  const noteIds = new Map(
    formData.getAll("note").map((pair) => {
      const [batchId = "", ...ids] = String(pair).toLowerCase().split(":");
      return [batchId, ids.slice(0, idCount)] as const;
    }),
  );
  // Always locked in ID order, like moveBatches, so two bulk saves can't wait on each other.
  const batchIds = [...noteIds.keys()].sort();
  const day = String(formData.get("date") ?? "");
  const timeZone = String(formData.get("timeZone") ?? "");
  const notes = String(formData.get("notes") ?? "").replaceAll("\r\n", "\n").trim();
  const accepted = String(formData.get("acceptedWarning") ?? "");
  const { occurredAt: pickedAt, error: dateError } = pickedTime(day, timeZone);

  if (batchIds.length === 0) return { error: "Tick at least one batch." };
  if (![...noteIds].every(([id, ids]) => ids.length === idCount && [id, ...ids].every(isId))) return { error: "Couldn't read the ticked batches. Reload the page and try again." };
  if (dateError !== undefined) return { error: dateError };
  if (type === "note" && !notes) return { error: "Write something in the note." };
  if (notes.length > MAX_NOTES_LENGTH) {
    return { error: `Notes can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }

  // Set if a batch isn't how the page showed it, so the list is loaded again.
  let isStale = false;
  let result: NoteBatchesState;
  try {
    result = await db.transaction(async (tx): Promise<NoteBatchesState> => {
      const names = await batchNames(tx, batchIds);
      const refuse = (batchId: string, reason: string) => ({
        error: `Nothing was saved. ${names.get(batchId) ?? "One of the batches"}: ${reason}`,
      });
      const placed: { batchId: string; occurredAt: Date; movedStart: Replacement[] }[] = [];
      let plants = 0;
      for (const batchId of batchIds) {
        const batch = await lockBatch(tx, batchId);
        if (batch.error !== undefined) {
          isStale = true;
          return refuse(batchId, "it was split or changed since. The list is up to date again, so check the ticks.");
        }
        const status = batchStatus(batch.startingPlantCount, batch.logged);
        if (status.stage === "Archived") {
          isStale = true;
          return refuse(batchId, `it was archived since. ${type === "watered" ? "Untick it, or unarchive it first." : `${type === "note" ? "Add the note" : "Log it"} on its own page, or untick it.`}`);
        }
        plants += status.plantCount;
        // Saved already, by a save whose reply got lost.
        if (batch.own.some((e) => e.id === noteIds.get(batchId)![0])) continue;
        if (growing && !canWater(status) && !(isLateFine && status.stage === "Drying" && status.plantCount > 0)) {
          isStale = true;
          return refuse(batchId, `it was harvested or has no plants left. ${growing}`);
        }
        if (needsFlower && !batch.logged.some((e) => e.type === "flipped" || e.type === "flowering")) {
          return refuse(batchId, "it hasn't been in flower yet, so it can't be rated on frost, density, stacking or trichomes. Untick it, or empty those.");
        }
        const place = placeAmong(batch.logged, batch.splitAt, { day, timeZone, pickedAt, what });
        if (place.error !== undefined) return refuse(batchId, place.error);
        // A forgotten watering can be from before the harvest (T285), so what counts is how it was then.
        if (isLateFine && !canWater(batchStatus(batch.startingPlantCount, place.before))) {
          isStale = true;
          return refuse(batchId, `it was harvested by then. Pick a day before that, or untick it.`);
        }
        placed.push({ batchId, occurredAt: place.occurredAt, movedStart: place.movedStart });
      }

      const refused = await check(tx);
      if (refused) return { error: refused };
      const moved = placed.filter((p) => p.movedStart.length > 0);
      const key = [day, ...moved.map((p) => p.batchId)].join(" ");
      if (moved.length > 0 && key !== accepted) {
        return {
          warning: {
            key,
            day,
            batches: moved
              .map(({ batchId }) => ({ id: batchId, name: names.get(batchId) ?? "One of the batches" }))
              .sort(byName),
          },
        };
      }

      await replaceInBatches(tx, moved.map((p) => p.movedStart));
      if (placed.length > 0) {
        const rows = placed.flatMap(({ batchId, occurredAt }) =>
          seen.map((fields, i) => ({ fields, batchId, occurredAt, id: noteIds.get(batchId)![i], notes: i === 0 ? notes || null : null })),
        );
        await before?.(tx);
        await tx.insert(events).values(
          rows.map(({ fields, id, batchId, occurredAt, notes }) => ({
            ...fields,
            id,
            type,
            occurredAt,
            batchId,
            userId: DEFAULT_USER_ID,
            notes,
            wateringId,
            // The real clock, not now(), which is from before any wait for the locks above.
            createdAt: sql`clock_timestamp()`,
          })),
        );
        if (needsNoResponse) {
          await tx.insert(events).values(
            rows.map(({ id, batchId, occurredAt }) => ({
              id: noteIds.get(batchId)!.at(-1)!,
              type: "follow_up" as const,
              occurredAt,
              batchId,
              userId: DEFAULT_USER_ID,
              followsEventId: id,
              createdAt: sql`clock_timestamp()`,
            })),
          );
        }
        await write?.(tx, rows);
      }
      return { saved: { eventIds: [...noteIds.values()].flat(), batches: batchIds.length, plants, movedStarts: moved.length } };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error(`Logging a ${what} on several batches failed`, err);
    return { error: `Couldn't save the ${what}. Nothing was saved. Please try again.`, isUnsure: true };
  }
  if (result.saved || isStale) refresh();
  return result;
}

/**
 * Takes back what was just saved on several batches (T59, T117, T251) by voiding it, all or nothing. Refused if one
 * was fixed since, or a training or problem was answered, e.g. on another phone, and names it. One
 * removed already is left alone.
 */
export async function undoNotes(eventIds: string[]): Promise<VoidState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const ids = [...new Set((Array.isArray(eventIds) ? eventIds : []).map((id) => String(id).toLowerCase()))];
  if (ids.length === 0 || !ids.every(isId)) return { error: "Pick a note." };
  let result: VoidState;
  try {
    result = await db.transaction((tx) => voidLogged(tx, ids));
  } catch (err) {
    console.error("undoNotes failed", err);
    return { error: "Couldn't undo it. Nothing was changed. Please try again." };
  }
  refresh();
  return result;
}

/**
 * A watering's events that still count, for fixing or undoing it on every batch at once (T283).
 * `wholeWatering` is how many batches the form said it's on, so one changed since is refused. Without
 * it, only the picked batch's own. Locks the batches, in ID order. Archived and split ones go along,
 * like for a note, since a watering never changes anything else.
 */
async function lockWatering(tx: Transaction, { batchId, eventId, wholeWatering }: { batchId: string; eventId: string; wholeWatering: string }) {
  const [picked] = isId(eventId)
    ? await tx.select({ wateringId: events.wateringId }).from(events).where(and(eq(events.id, eventId), eq(events.batchId, batchId)))
    : [];
  if (!picked?.wateringId) return { error: "That watering doesn't exist." };
  const { wateringId } = picked;
  const on = await tx.selectDistinct({ id: events.batchId }).from(events).where(eq(events.wateringId, wateringId));
  const batchIds = on.map((b) => b.id).sort();
  await tx.select({ id: batches.id }).from(batches).where(inArray(batches.id, batchIds)).orderBy(asc(batches.id)).for("update");
  // Read after the lock, so a save this one waited for is counted.
  const all = (await readActiveEvents(tx, ...batchIds)).filter((e) => e.wateringId === wateringId);
  const own = all.find((e) => e.id === eventId);
  if (!own) return { error: (await missingEvent(tx, batchId, eventId)).message };
  if (wholeWatering && String(all.length) !== wholeWatering) return { error: CHANGED_SINCE };
  return { wateringId, own, all, rows: wholeWatering ? all : [own] };
}

/**
 * Changes what a watering was (T283), on the picked batch or every batch it's on. `waterings` is never
 * edited, so the right one is a new row, and the events are logged again pointing to it.
 */
async function fixWatering(tx: Transaction, formData: FormData): Promise<VoidState> {
  const get = (name: string) => String(formData.get(name) ?? "");
  const read = readWatering(get);
  if (read.error !== undefined) return { error: read.error };
  const recipeId = get("recipeId") || null;
  if (recipeId && !isId(recipeId)) return { error: "Reload the page and try again." };
  const locked = await lockWatering(tx, { batchId: get("batchId"), eventId: get("eventId"), wholeWatering: get("wholeWatering") });
  if (locked.error !== undefined) return { error: locked.error };
  const { rows, all } = locked;

  const [saved] = await tx.select().from(waterings).where(eq(waterings.id, locked.wateringId));
  const { amount, unit, measuredAs, ec, ph, runoffEc, runoffPh, runoffPercent } = read;
  const values = { amount, unit, measuredAs, recipeId, ec, ph, runoffEc, runoffPh, runoffPercent };
  if ((Object.keys(values) as (keyof typeof values)[]).every((k) => values[k] === saved[k])) {
    return { error: "That's what it says already." };
  }
  // One batch's share of a total isn't known, so both waterings would count the whole amount.
  if (saved.measuredAs === "total" && rows.length < all.length) {
    return { error: "That amount is for all its batches together, so change it on all of them. Reload the page and try again." };
  }
  if (recipeId) {
    const [recipe] = await tx.select({ id: recipes.id }).from(recipes).where(eq(recipes.id, recipeId));
    if (!recipe) return { error: "That recipe doesn't exist anymore. Nothing was saved." };
  }
  const wateringId = crypto.randomUUID();
  await tx.insert(waterings).values({ id: wateringId, ...values, userId: DEFAULT_USER_ID });
  await replaceInBatches(tx, rows.map((e) => [{ ...e, wateringId, reason: get("notes").trim() || null, keepsCreatedAt: true }]));
  return { ok: true, batchesFixed: rows.length > 1 ? rows.length : undefined };
}

/** Voids what logOnBatches saved together, all or nothing. Locks their batches, in ID order. */
/**
 * Checks a turn of a repeating task that's also noted on each batch (T243), e.g. a weekly spray. The
 * check says the run did it, the events say it on the timelines. Skipping one is checkTurn's.
 */
export async function checkTurnOnBatches(formData: FormData): Promise<CheckState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const [id, runId, taskId] = ["id", "runId", "taskId"].map((n) => String(formData.get(n) ?? ""));
  const day = String(formData.get("day") ?? "");
  if (![id, runId, taskId].every(isId) || String(formData.get("date") ?? "") < day) return { error: "Reload the page and try again." };
  const [task] = await db.select().from(scheduleTasks).where(eq(scheduleTasks.id, taskId));
  const [own] = await db.select({ id: taskChecks.id }).from(taskChecks).where(eq(taskChecks.id, id));
  // The same one sent twice, e.g. after a lost connection, is saved.
  if (own) return { ok: true };
  const changed = "The schedule was changed, so nothing was saved. The page is up to date again.";
  if (!task) return { error: changed };
  let wasTicked = false;
  const { error, warning } = await logOnBatches(formData, {
    type: "task",
    seen: [{ scheduleTaskId: taskId, taskName: task.name, taskSkipped: false }],
    check: async (tx) => {
      const [now] = await tx
        .select({ task: scheduleTasks, scheduleId: runs.scheduleId })
        .from(scheduleTasks)
        .innerJoin(runs, and(eq(runs.id, runId), eq(runs.scheduleId, scheduleTasks.scheduleId)))
        .where(eq(scheduleTasks.id, taskId));
      if (!now || now.task.removedAt || !now.task.onBatches || now.task.name !== task.name) return changed;
      const batchIds = formData.getAll("note").map((pair) => String(pair).split(":")[0]);
      const outside = await tx.select({ id: batches.id }).from(batches).where(and(inArray(batches.id, batchIds), or(isNull(batches.runId), ne(batches.runId, runId))));
      if (outside.length > 0) return "A batch isn't in this run any more. Nothing was saved. The page is up to date again.";
      const [other] = await tx.select({ id: taskChecks.id }).from(taskChecks).where(and(eq(taskChecks.runId, runId), eq(taskChecks.scheduleTaskId, taskId), eq(taskChecks.day, day), isNull(taskChecks.removedAt)));
      wasTicked = !!other;
      return other && "It was ticked already.";
    },
    write: async (tx, rows) => {
      // Two at the same moment: the second one fails here, so its notes don't stay either.
      await tx.insert(taskChecks).values({ id, runId, scheduleTaskId: taskId, taskName: task.name, day, eventIds: rows.map((r) => r.id), userId: DEFAULT_USER_ID });
    },
  });
  refresh();
  if (wasTicked) return { ok: true, wasTicked };
  if (warning) return { error: "That day is before a batch's guessed start. Fix its start date first." };
  return error ? { error } : { ok: true };
}

/** Takes checks of repeating tasks back by hiding them, with what they noted on the batches (T243). */
export async function undoChecks(ids: string[]): Promise<CheckState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!Array.isArray(ids) || ids.length === 0 || !ids.every((v) => isId(String(v)))) {
    return { error: "Reload the page and try again." };
  }
  let result: CheckState;
  try {
    result = await db.transaction(async (tx): Promise<CheckState> => {
      const checks = await tx.select({ eventIds: taskChecks.eventIds }).from(taskChecks).where(and(inArray(taskChecks.id, ids), isNull(taskChecks.removedAt))).for("update");
      const eventIds = checks.flatMap((c) => c.eventIds);
      if (eventIds.length > 0) {
        const latest = await latestVersions(tx, eventIds);
        const undone = await voidLogged(tx, eventIds.map((id) => latest.get(id)?.id ?? id));
        if (undone.error) return { error: undone.error };
      }
      await tx.update(taskChecks).set({ removedAt: new Date(), removedBy: DEFAULT_USER_ID }).where(and(inArray(taskChecks.id, ids), isNull(taskChecks.removedAt)));
      return { ok: true };
    });
  } catch (err) {
    console.error("undoChecks failed", err);
    return { error: "Couldn't undo it. Nothing was changed. Please try again." };
  }
  refresh();
  return result;
}

async function voidLogged(tx: Transaction, ids: string[]): Promise<VoidState> {
  const rows = await tx
    .select({ id: events.id, batchId: events.batchId })
    .from(events)
    .where(and(inArray(events.id, ids), inArray(events.type, ["note", "watered", "rating", "problem", "training", "follow_up", "task"])));
  if (rows.length !== ids.length) return { error: "Those don't exist." };
  const batchIds = [...new Set(rows.map((r) => r.batchId))].sort();
  await tx
    .select({ id: batches.id })
    .from(batches)
    .where(inArray(batches.id, batchIds))
    .orderBy(asc(batches.id))
    .for("update");
  const fixed = await tx
    .select({ batchId: events.batchId })
    .from(events)
    .where(inArray(events.replacesEventId, ids));
  if (fixed.length > 0) {
    const names = await batchNames(tx, fixed.map((f) => f.batchId));
    return {
      error: `Nothing was undone. It was changed since on ${[...names.values()].sort().join(", ")}. Use "Fix a mistake" on a batch's page instead.`,
    };
  }
  // The answer can be on a batch it was split into since. Saving one locks this batch too.
  const answers = await tx
    .select({ id: events.id, batchId: events.batchId })
    .from(events)
    .where(and(inArray(events.followsEventId, ids), notInArray(events.id, ids)));
  if (answers.length > 0) {
    const voided = await tx.select({ id: events.voidsEventId }).from(events).where(inArray(events.voidsEventId, answers.map((a) => a.id)));
    const counting = answers.filter((a) => !voided.some((v) => v.id === a.id));
    if (counting.length > 0) {
      const names = await batchNames(tx, counting.map((a) => a.batchId));
      return { error: `Nothing was undone. It was answered since on ${[...names.values()].sort().join(", ")}. Remove the answer there first.` };
    }
  }
  const own = (await readActiveEvents(tx, ...batchIds)).filter((e) => ids.includes(e.id));
  if (own.length > 0) await insertVoids(tx, own.map((e) => ({ ...e, reason: null })));
  return { ok: true };
}

export type TickProgramState = NoteBatchesState & {
  /** Nothing was saved: this turn was ticked already, maybe on another phone. */
  wasTicked?: boolean;
};

/**
 * Ticks one turn of a table's program as done (T24), and logs it on every batch growing there, all or
 * nothing: a watering for feeding, and a note tagged "IPM / spray" for IPM. The amount is what the
 * grower says went on, not what was planned. Sent and retried like noteBatches.
 */
export async function tickProgram(formData: FormData): Promise<TickProgramState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const get = (name: string) => String(formData.get(name) ?? "");
  const [id, tableProgramId, stepId, wateringId] = ["id", "tableProgramId", "stepId", "wateringId"].map((n) => get(n).toLowerCase());
  const recipeId = get("recipeId").toLowerCase();
  const turn = Number(get("turn"));
  if (![id, tableProgramId, stepId, wateringId].every(isId) || (recipeId && !isId(recipeId)) || !Number.isInteger(turn)) {
    return { error: "Reload the page and try again." };
  }
  const read = readWatering(get);
  if (read.error !== undefined) return { error: read.error };
  const { amount, unit, measuredAs, ec, ph, runoffEc, runoffPh, runoffPercent } = read;
  const pairs = formData.getAll("note").map((pair) => String(pair).toLowerCase().split(":"));
  const batchIds = pairs.map(([batchId]) => batchId);

  // The kind only picks how it's logged, and the turn's own program is checked against it below.
  const isFeeding = get("kind") === "feeding";
  const [[step], [recipe], products] = await Promise.all([
    db.select({ name: programSteps.name, recipeId: programSteps.recipeId }).from(programSteps).where(eq(programSteps.id, stepId)),
    recipeId ? db.select().from(recipes).where(eq(recipes.id, recipeId)) : [],
    recipeId ? db.select().from(recipeProducts).where(eq(recipeProducts.recipeId, recipeId)).orderBy(asc(recipeProducts.position)) : [],
  ]);
  const stepName = step?.name ?? recipe?.name;
  if (!stepName) return { error: "Reload the page and try again." };
  // A watering has its recipe and amount. A note says them itself, so it still reads right after the recipe changes.
  const said = isFeeding
    ? !recipe && stepName
    : [stepName, amountOver(read, batchIds.length), products.map((p) => `${p.product} ${perGallonText(p)}`).join(", ")].filter(Boolean).join(" · ");
  formData.set("notes", [said, get("notes").trim()].filter(Boolean).join("\n"));

  let wasTicked = false;
  let tagIds: string[] = [];
  const result = await logOnBatches(formData, {
    type: isFeeding ? "watered" : "note",
    wateringId: isFeeding ? wateringId : undefined,
    growing: "The page is up to date again, so check the table and tick it again.",
    check: async (tx) => {
      const claimed = await claimTurn(tx, { id, tableProgramId, turn, stepId, stepName: get("stepName"), day: get("date"), timeZone: get("timeZone") });
      if (claimed.isSaved) return undefined;
      wasTicked = claimed.wasTicked ?? false;
      if (claimed.error !== undefined || !claimed.step) return claimed.error ?? "This was ticked already.";
      // The recipe's version is the one the page showed, which is what was mixed.
      const all = await tx.select({ id: recipes.id, replacesRecipeId: recipes.replacesRecipeId }).from(recipes);
      const isSameRecipe = claimed.step.recipeId ? newestRecipe(all, claimed.step.recipeId)?.id === newestRecipe(all, recipeId)?.id : !recipeId;
      if ((claimed.program.kind === "feeding") !== isFeeding || !isSameRecipe) {
        return "The program was changed, so nothing was saved. The page is up to date again.";
      }
      if (!claimed.tableId) return "This program is on a reservoir. Reload the page and try again.";
      const error = await onTableError(tx, claimed.tableId, batchIds);
      if (error) return error;
      if (!isFeeding) {
        // Without the tag if the grower hid it.
        const [tag] = await tx.select().from(noteTags).where(eq(noteTags.id, READY_TAGS[3].id)).for("share");
        tagIds = tag && !tag.removedAt ? [tag.id] : [];
      }
      return undefined;
    },
    before: async (tx) => {
      await tx.insert(programChecks).values({
        id, tableProgramId, turn, programStepId: stepId, recipeId: recipeId || null, stepName, day: get("date"), eventIds: pairs.map(([, eventId]) => eventId), userId: DEFAULT_USER_ID,
      });
      if (!isFeeding) return;
      await tx.insert(waterings).values({ id: wateringId, amount, unit, measuredAs, recipeId: recipeId || null, ec, ph, runoffEc, runoffPh, runoffPercent, userId: DEFAULT_USER_ID });
    },
    write: (tx, rows) => insertEventTags(tx, rows.map((r) => ({ id: r.id, tagIds }))),
  });
  // Whatever refused it, the page showed something old.
  if (result.error) refresh();
  return wasTicked ? { wasTicked } : result;
}

export type TickProgramsState = { error?: string; results?: TickProgramState[] };

/** Ticks the same mix on several tables (T287), each by itself like tickProgram, so one that changed doesn't hold up the others. */
export async function tickPrograms(forms: FormData[]): Promise<TickProgramsState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  const results: TickProgramState[] = [];
  for (const formData of forms) results.push(await tickProgram(formData));
  return { results };
}

/** A tick is for everything growing on the table, since that's what the mix was worked out for. */
async function onTableError(tx: Transaction, tableId: string, batchIds: string[]): Promise<string | undefined> {
  const own = await tx.select({ id: zones.id }).from(zones).where(eq(zones.tableId, tableId));
  const there = await batchesIn(tx, own.map((z) => z.id));
  const changed = "What's on the table changed since this page loaded, so nothing was saved. It's up to date again: check the amount and tick it again.";
  if (!batchIds.every((id) => there.some((b) => b.id === id))) return changed;
  for (const { id } of there.filter((b) => !batchIds.includes(b.id))) {
    // Only read, not locked: these aren't in ID order with the ones that are.
    const [batch] = await tx.select({ startingPlantCount: batches.startingPlantCount, splitEventId: batches.splitEventId }).from(batches).where(eq(batches.id, id));
    const inherited = await readInherited(tx, batch.splitEventId);
    if (inherited && canWater(batchStatus(batch.startingPlantCount, [...inherited.history, ...(await readActiveEvents(tx, id))]))) return changed;
  }
  return undefined;
}

/** Skips one turn of a table's program: nothing is logged, and the next step counts from that day. */
export async function skipProgram(formData: FormData): Promise<TickProgramState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const get = (name: string) => String(formData.get(name) ?? "");
  const [id, tableProgramId, stepId] = ["id", "tableProgramId", "stepId"].map((n) => get(n).toLowerCase());
  const turn = Number(get("turn"));
  const day = get("date");
  if (![id, tableProgramId, stepId].every(isId) || !Number.isInteger(turn)) return { error: "Reload the page and try again." };
  const { error: dayError } = pickedTime(day, get("timeZone"));
  if (dayError !== undefined) return { error: dayError };
  let result: TickProgramState;
  try {
    result = await db.transaction(async (tx): Promise<TickProgramState> => {
      const claimed = await claimTurn(tx, { id, tableProgramId, turn, stepId, stepName: get("stepName"), day, timeZone: get("timeZone") });
      const saved = { saved: { eventIds: [], batches: 0, plants: 0, movedStarts: 0 } };
      if (claimed.isSaved) return saved;
      if (claimed.wasTicked) return { wasTicked: true };
      if (claimed.error !== undefined || !claimed.step) return { error: claimed.error };
      const all = await tx.select().from(recipes);
      const stepName = claimed.step.name ?? newestRecipe(all, claimed.step.recipeId!)!.name;
      await tx.insert(programChecks).values({ id, tableProgramId, turn, programStepId: stepId, stepName, day, isSkipped: true, eventIds: [], userId: DEFAULT_USER_ID });
      return saved;
    });
  } catch (err) {
    console.error("skipProgram failed", err);
    return { error: "Couldn't skip it. Nothing was saved. Please try again." };
  }
  refresh();
  return result;
}

/** Takes the last turn of a table's program back, with everything it logged. */
export async function undoProgramTick(id: string): Promise<VoidState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!isId(String(id))) return { error: "Reload the page and try again." };
  let result: VoidState;
  try {
    result = await db.transaction(async (tx): Promise<VoidState> => {
      const [check] = await tx.select().from(programChecks).where(eq(programChecks.id, id));
      if (!check) return { error: "That doesn't exist." };
      // The batches first, like a tick. What it logged never changes, so reading it before the lock is fine.
      if (check.eventIds.length > 0 && !check.removedAt) {
        // As they are now, so a watering whose date or amount was fixed since goes too (T290).
        const latest = await latestVersions(tx, check.eventIds);
        const undone = await voidLogged(tx, check.eventIds.map((id) => latest.get(id)?.id ?? id));
        if (undone.error) return undone;
      }
      await tx.select({ id: tablePrograms.id }).from(tablePrograms).where(eq(tablePrograms.id, check.tableProgramId)).for("update");
      const last = await lastTurn(tx, check.tableProgramId);
      if (last && last.turn > check.turn) throw new LaterTurn();
      if (check.fillId && !check.removedAt) {
        const removed = { removedAt: new Date(), removedBy: DEFAULT_USER_ID };
        const [fill] = await tx.update(reservoirFills).set(removed).where(and(eq(reservoirFills.id, check.fillId), isNull(reservoirFills.removedAt))).returning({ readingId: reservoirFills.readingId });
        if (fill?.readingId) await tx.update(readings).set(removed).where(and(eq(readings.id, fill.readingId), isNull(readings.removedAt)));
      }
      await tx.update(programChecks).set({ removedAt: new Date(), removedBy: DEFAULT_USER_ID }).where(and(eq(programChecks.id, id), isNull(programChecks.removedAt)));
      return { ok: true };
    });
  } catch (err) {
    if (err instanceof LaterTurn) result = { error: "A later step of this program was ticked since. Undo that one first." };
    else {
      console.error("undoProgramTick failed", err);
      return { error: "Couldn't undo it. Nothing was changed. Please try again." };
    }
  }
  refresh();
  return result;
}

/** Thrown, not returned, so what was voided before it is taken back. */
class LaterTurn extends Error {}

/**
 * Voids the same stage event on several batches at once (T101): the picked one, and the ticked events
 * of other batches, which must still be the same event on the same day. If it can't be undone on one
 * of them, none change. The moves stay as they are.
 */
async function voidStepOnBatches(
  tx: Transaction,
  { reason, harvestMoves, ...ticked }: {
    batchId: string;
    eventId: string;
    alsoEventIds: string[];
    timeZone: string;
    reason: string | null;
    harvestMoves?: Map<string, string>;
  },
): Promise<VoidState> {
  const locked = await lockSameStep(tx, ticked);
  if (locked.error !== undefined) return { error: locked.error };
  const { rows, blocked, total } = locked;

  const movesToo: ActiveEvent[] = [];
  for (const { id, name, batch, event } of rows) {
    const along = harvestMoveToUndo(batch, event, harvestMoves);
    const blocker = batch.own.some((e) => e.type === "split")
      ? "It was split, so the batches split from it would change too. Undo it there by itself."
      : hasLaterStage(batch.own, event)
        ? "It has a later stage, so undoing this wouldn't bring back the stage before. Undo that one first."
        : (voidBlocker(event.type, batch.own) ?? leftBehindError(batch.own, event, ticked.timeZone) ?? along.error);
    if (blocker) blocked.push({ id, name, reason: blocker });
    if (along.move) movesToo.push(along.move);
  }
  if (blocked.length > 0) {
    blocked.sort(byName);
    return {
      error: `Nothing was changed. It can't be undone on ${blocked.length} of the ${total} batches.`,
      blocked,
    };
  }

  await insertVoids(tx, [
    ...rows.map(({ event }) => ({ ...event, reason })),
    ...movesToo.map((move) => ({ ...move, reason: UNDONE_WITH_HARVEST })),
  ]);
  return { ok: true, batchesUndone: rows.length };
}

/**
 * The move saved with a harvest, to undo along with it (T154), if the grower left that ticked and
 * the batch still has the move the form showed. The batch's only move can't be undone.
 */
function harvestMoveToUndo(
  batch: LockedBatch,
  event: ActiveEvent,
  harvestMoves: Map<string, string> | undefined,
): { move?: ActiveEvent; error?: string } {
  const shown = shownMove(harvestMoves, event.id);
  if (!shown) return {};
  const move = moveSavedWithHarvest(batch.own, event);
  if (move?.id !== shown.shownId) return { error: CHANGED_SINCE };
  if (!move) return {};
  const blocker = voidBlocker(move.type, batch.own);
  return blocker ? { error: `${blocker} Untick the move to undo only the harvest.` } : { move };
}

/**
 * Voids one event, so it no longer counts towards the batch's stage, zone or plant count. With
 * `alsoEventId`s, a stage event is voided on those batches too (voidStepOnBatches). With
 * `wholeWatering`, so is a watering on every batch it's on (T283).
 */
export async function voidEvent(formData: FormData): Promise<VoidState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const batchId = String(formData.get("batchId") ?? "");
  const eventId = String(formData.get("eventId") ?? "");
  const notes = String(formData.get("notes") ?? "").trim();
  const alsoEventIds = [...new Set(formData.getAll("alsoEventId").map((id) => String(id)))];
  const harvestMoves = readHarvestMoves(formData);

  if (!batchId) return { error: "Pick a batch." };
  if (!eventId) return { error: "Pick an event." };
  if (notes.length > MAX_NOTES_LENGTH) {
    return { error: `The reason can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }

  let result: VoidState;
  try {
    result = await db.transaction(async (tx): Promise<VoidState> => {
      const wholeWatering = String(formData.get("wholeWatering") ?? "");
      if (wholeWatering) {
        const water = await lockWatering(tx, { batchId, eventId, wholeWatering });
        if (water.error !== undefined) return { error: water.error };
        await insertVoids(tx, water.rows.map((e) => ({ ...e, reason: notes || null })));
        return { ok: true, batchesUndone: water.rows.length };
      }
      if (alsoEventIds.length > 0) {
        const timeZone = String(formData.get("timeZone") ?? "");
        const [picked] = isId(eventId) ? await tx.select({ type: events.type }).from(events).where(eq(events.id, eventId)) : [];
        if (picked?.type === "note") {
          const same = await lockSameNotes(tx, { batchId, eventId, alsoEventIds, timeZone });
          if (same.error !== undefined) return same;
          await insertVoids(tx, same.rows.map(({ event }) => ({ ...event, reason: notes || null })));
          return { ok: true, batchesFixed: same.rows.length };
        }
        return voidStepOnBatches(tx, {
          batchId,
          eventId,
          alsoEventIds,
          timeZone,
          reason: notes || null,
          harvestMoves,
        });
      }
      // Split batches are let in because voidBlocker allows fixing their stage events and notes.
      const batch = await lockBatch(tx, batchId, { allowSplit: true });
      if (batch.error !== undefined) return { error: batch.error };

      const event = batch.own.find((e) => e.id === eventId);
      if (!event) return { error: (await missingEvent(tx, batchId, eventId)).message };
      const blocker =
        archivedFixBlocker(event.type, archivedStage(batch)) ??
        voidBlocker(event.type, batch.own) ??
        leftBehindError(batch.own, event, String(formData.get("timeZone") ?? "") || undefined);
      if (blocker) return { error: blocker };
      const kind = followable(event);
      const answers = kind ? await followUpsOn(tx, event) : [];
      if (kind && answers.length > 0) {
        return { error: followedError(kind, kind === "training" && answers.every((a) => a.score === null)) };
      }
      if (event.type === "jar") {
        const stranded = strandedJarError(batch.own.filter((e) => e.id !== eventId), String(formData.get("timeZone") ?? "") || "UTC");
        if (stranded) return { error: stranded };
      }
      const bred = await breedingVoidError(tx, event);
      if (bred) return { error: bred };
      const along = harvestMoveToUndo(batch, event, harvestMoves);
      if (along.error) return { error: along.error };
      const pair = pairedHarvest(batch, event, formData);
      if (pair.error !== undefined) return { error: pair.error };
      const left = pair.harvest && leftBehindError(batch.own, pair.harvest, String(formData.get("timeZone") ?? "") || undefined);
      if (left) return { error: `${left} Or untick the harvest.` };

      await insertVoids(tx, [
        ...(pair.harvest ? [{ ...pair.harvest, reason: UNDONE_WITH_MOVE }] : []),
        { ...event, reason: notes || null },
        ...(along.move ? [{ ...along.move, reason: UNDONE_WITH_HARVEST }] : []),
      ]);
      return { ok: true };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("voidEvent failed", err);
    return { error: "Couldn't undo it. Nothing was changed. Please try again." };
  }

  // Reopened after "changed since", the form has to show what it is now.
  if (result.ok || result.error === CHANGED_SINCE) refresh();
  return result;
}

// Reads on from "The start can't be after the batch …".
const HAPPENED: Partial<Record<ActiveEvent["type"], string>> = {
  rooted: "was rooted",
  moved: "was moved",
  to_veg: "went to veg",
  flipped: "was flipped",
  flowering: "started flowering",
  harvested: "was harvested",
  dry_done: "finished drying",
  archived: "was archived",
  loss: "lost plants",
  note: "got a note",
  herm: "hermed",
  height: "was measured",
  first_pistils: "showed its first pistils",
  sprouted: "sprouted",
  split: "was split",
};

/**
 * Works out a batch's start on its new date. Its first move goes along if it was logged with it:
 * on the same day, with nothing in between. See moveFollowsStart. `own` is every event on the
 * batch that still counts, oldest first. `reason` is the grower's, for the start only.
 */
function placeStart(
  own: ActiveEvent[],
  start: ActiveEvent,
  { day, pickedAt, guess }: KnownDate,
  timeZone: string,
  reason: string | null,
) {
  const second = own[own.indexOf(start) + 1];
  const move = moveFollowsStart(start, second, timeZone) ? second : undefined;

  const next = own.find((e) => e !== start && e !== move);
  if (next && day > dayIn(timeZone, next.occurredAt)) {
    const happened = HAPPENED[next.type] ?? "had its next event";
    return { error: `The start can't be after the batch ${happened}.` };
  }
  // The start always comes first, so on a day with other events it goes just before them.
  const occurredAt =
    next && pickedAt >= next.occurredAt ? new Date(next.occurredAt.getTime() - 1) : pickedAt;
  const fixed: Replacement[] = [{ ...withGuess(start, guess), reason }];
  if (move) fixed.push({ ...moveWithStart(move, guess !== null), reason: WENT_WITH_START });
  return { fixed: fixed.map((e) => ({ ...e, occurredAt })) };
}

/**
 * Changes the sown date of a seed pop: the picked batch and every other one that goesAlong. Each
 * batch's notes and first move are handled like when it's fixed by itself. If the new date doesn't
 * work for one of them, none change.
 */
async function fixPopStart(
  tx: Transaction,
  { batchId, eventId, known, timeZone, reason }: {
    batchId: string;
    eventId: string;
    known: KnownDate;
    timeZone: string;
    reason: string | null;
  },
): Promise<FixDateState> {
  // Read without a lock, which is fine because it never changes. Locking this batch first could
  // leave two saves waiting for each other.
  const [picked] = await tx
    .select({ seedPopId: batches.seedPopId })
    .from(batches)
    .where(eq(batches.id, batchId));
  if (!picked) return { error: "That batch doesn't exist." };
  if (!picked.seedPopId) return { error: "That batch isn't linked to a seed pop." };

  const pop = await tx
    .select({ id: batches.id, startingPlantCount: batches.startingPlantCount })
    .from(batches)
    .where(eq(batches.seedPopId, picked.seedPopId))
    .orderBy(asc(batches.id))
    .for("update");
  // Read after the lock, so a save this one waited for is counted.
  const active = await readActiveEvents(tx, ...pop.map((b) => b.id));
  const pickedStart = active.find((e) => e.id === eventId);
  if (!pickedStart) return { error: (await missingEvent(tx, batchId, eventId)).message };
  if (pickedStart.batchId !== batchId || pickedStart.type !== "sown") {
    return { error: "Only the sown date can be changed for a whole seed pop." };
  }
  const pickedBatch = pop.find((b) => b.id === batchId);
  const pickedStage =
    pickedBatch &&
    batchStatus(pickedBatch.startingPlantCount, active.filter((e) => e.batchId === batchId)).stage;
  const archived = archivedFixBlocker("sown", pickedStage);
  if (archived) return { error: archived };

  const fixed: Replacement[][] = [];
  const blocked: { id: string; name: string; reason: string }[] = [];
  for (const { id, startingPlantCount } of pop) {
    const own = active.filter((e) => e.batchId === id);
    const start = own.find((e) => isStart(e.type));
    // One that was fixed to a clone (T222) wasn't sown with them.
    if (!start || start.type !== "sown" || (start !== pickedStart && !goesAlong(pickedStart, start, timeZone))) continue;
    const placed = placeStart(own, start, known, timeZone, reason);
    if (placed.error === undefined) {
      fixed.push(placed.fixed);
      continue;
    }
    // Archived batches of the pop go along (T158): they were sown that day too. Only the picked
    // batch can't be archived, since an archived batch only offers its notes.
    const isArchived = batchStatus(startingPlantCount, own).stage === "Archived";
    blocked.push({
      id,
      name: await batchName(tx, id),
      reason: isArchived
        ? `${placed.error} Unarchive it first, with the Unarchive button on its page:`
        : placed.error,
    });
  }
  if (blocked.length > 0) {
    blocked.sort(byName);
    return {
      error: `Nothing was changed. The new date doesn't work for ${blocked.length} of the ${blocked.length + fixed.length} batches.`,
      blocked,
    };
  }

  await replaceInBatches(tx, fixed);
  return { ok: true, popChanged: fixed.length };
}

type LockedBatch = Exclude<Awaited<ReturnType<typeof lockBatch>>, { error: string }>;

/** A locked batch's stage, for archivedFixBlocker. */
const archivedStage = (batch: LockedBatch) =>
  batchStatus(batch.startingPlantCount, batch.logged).stage;

type DateFixPlan =
  | { error: string }
  | {
      error?: undefined;
      /** Asks first: the order looks wrong, or a note would move a guessed start. */
      warning?: string;
      /** A guessed start that moves back to fit. Saved before `fixed`. */
      movedStart: Replacement[];
      /** The event on its new date, and the move that goes along with it. */
      fixed: Replacement[];
    };

/**
 * Works out a new date for a stage event, move, loss or note on a locked batch, without saving
 * anything. A stage event takes the move that was saved on its day for lack of a date along, unless
 * that would put it on the other side of another move. Used for one batch and for several at once.
 */
async function planDateFix(
  tx: Transaction,
  batch: LockedBatch,
  event: ActiveEvent,
  { day, pickedAt, guess }: KnownDate,
  timeZone: string,
  reason: string | null,
  /**
   * The grower left "also the move" ticked on a harvest (T154): the move it showed, or undefined
   * if it showed none. Left out if unticked, so the harvest's move stays.
   */
  harvestMove?: { shownId: string | undefined },
  /**
   * The grower picked the harvest's move, and left "also the harvest" ticked (T174). `event` is the
   * harvest, so both follow the same rules as when the harvest was picked.
   */
  pickedMove?: ActiveEvent,
): Promise<DateFixPlan> {
  const { type } = event;
  const bred = await breedingDateError(tx, event, day, timeZone);
  if (bred) return { error: bred };
  const split = batch.own.find((e) => e.type === "split");
  if (!isStep(type) && type !== "moved" && type !== "loss" && !isObservation(type)) {
    return {
      error: "This event can't get a new date.",
    };
  }

  if (split && day > dayIn(timeZone, split.occurredAt)) {
    return {
      error: `That date is after the split. Pick ${type === "note" ? "Remove note" : "Didn't happen"} instead, then log the ${type === "note" ? "note" : "event"} on the new batches.`,
    };
  }
  // Stage events on the same day go in grow order, so this one goes before any later stages.
  // Only this batch's own: anything from before a split always comes first.
  const laterThatDay = isStep(type)
    ? batch.own.filter((e) => isLaterStep(e.type, type) && dayIn(timeZone, e.occurredAt) === day)
    : [];
  /** Where the event goes among the batch's others, leaving out a move that goes along. */
  const place = (move?: ActiveEvent) => {
    const others = batch.logged.filter((e) => e !== event && e !== split && e !== move);
    const what = observationName(type);
    const placed = placeAmong(others, batch.splitAt, { day, timeZone, pickedAt, what });
    if (placed.error !== undefined) return { error: placed.error };
    let { occurredAt } = placed;
    if (laterThatDay.length > 0) {
      // Just before the first of them. They stay as they are.
      occurredAt = new Date(Math.min(...laterThatDay.map((e) => e.occurredAt.getTime())) - 1);
    } else if (split && occurredAt > split.occurredAt) {
      // On the day of the split, never later than the split itself.
      occurredAt = split.occurredAt;
    }
    return { ...placed, others, occurredAt };
  };

  if (harvestMove && moveSavedWithHarvest(batch.own, event)?.id !== harvestMove.shownId) {
    return { error: CHANGED_SINCE };
  }
  // Moves stay locked after a split, and a harvested batch is never split.
  const along =
    isStep(type) && !split ? moveAlong(batch.own, event, timeZone, harvestMove !== undefined) : undefined;
  let move = along?.move;
  let placed = place(move);
  if (placed.error !== undefined) return { error: placed.error };
  if (move && along?.isHarvestMove && !keepsMoveOrder(batch.own, move, placed.occurredAt)) {
    return {
      error: pickedMove
        ? "On that date this move would pass another move, so the batch could end up in the wrong zone. Fix that other move first."
        : "The move saved with the harvest can't go along: it would pass another move. Untick it, or fix that move first.",
    };
  }
  if (move && !keepsMoveOrder(batch.own, move, placed.occurredAt)) {
    // It stays where it is, so the event has to fit around it.
    move = undefined;
    placed = place();
    if (placed.error !== undefined) return { error: placed.error };
  }
  const { others, before, after, movedStart } = placed;
  let { occurredAt } = placed;

  // Like when it's logged late (T285): never once it was cut.
  if (type === "watered" && !canWater(batchStatus(batch.startingPlantCount, before))) {
    return { error: "It was harvested, archived or had no plants left by then. Pick a day before that." };
  }
  // A response or "dealt with" never comes before what it's about.
  if (event.followsEventId) {
    const replaces = await readReplaces(tx, [...new Set(batch.logged.map((e) => e.batchId))]);
    const root = rootId(event.followsEventId, replaces);
    const target = batch.logged.find((e) => followable(e) && rootId(e.id, replaces) === root);
    const targetDay = target && dayIn(timeZone, target.occurredAt);
    if (targetDay && day < targetDay) {
      return { error: `What it's about was logged on ${formatCalendarDay(targetDay)}. Pick that day or later.` };
    }
  } else if (followable(event)) {
    const first = (await followUpsOn(tx, event)).at(0);
    const firstDay = first && dayIn(timeZone, first.occurredAt);
    if (firstDay && day > firstDay) {
      const what =
        followable(event) === "problem"
          ? "It was marked as dealt with"
          : first.score === null
            ? 'It was marked "no response needed"'
            : "Its response was logged";
      return { error: `${what} on ${formatCalendarDay(firstDay)}. Pick that day or earlier, or fix that date first.` };
    }
    // On the same day, it still shows before its follow-up.
    if (first && occurredAt >= first.occurredAt) occurredAt = new Date(first.occurredAt.getTime() - 1);
  }

  // Weights and smoke reviews stay after the harvest, whichever of them moves (T88, T81, T29).
  const dryError = isAfterHarvest(type)
    ? beforeHarvestError(others, day, timeZone)
    : isWeightType(type)
      ? passesWeightError(others, day, timeZone)
      : undefined;
  if (dryError) return { error: dryError };
  if (type === "jar") {
    const jarError = unfilledError([event], others, day, timeZone) ?? strandedJarError([...others, { ...event, occurredAt }], timeZone);
    if (jarError) return { error: jarError };
  }

  let warning: string | undefined;
  if (isObservation(type)) warning = noteWarning(day, movedStart, observationName(type));
  if (type === "sprouted") {
    warning = [warning, sproutWarning(before)].filter(Boolean).join(" ") || undefined;
  }
  if (type === "first_pistils") {
    const blocker = pistilsBlocker(others, day, timeZone);
    if (blocker) return { error: blocker };
  }
  if (type === "moved") {
    const change = moveOrderChange(batch.logged, event, before, after);
    if (change) {
      const zoneIds = [change.oldLatest, change.newLatest, ...change.passed].map((e) => e.zoneId!);
      const names = new Map<string, string>();
      for (const id of new Set(zoneIds)) names.set(id, (await zoneNamed(tx, id)) ?? "another zone");
      warning = moveOrderWarning(
        change,
        event,
        (e) => names.get(e.zoneId!)!,
        (e) => formatCalendarDay(dayIn(timeZone, e.occurredAt)),
        formatCalendarDay(day),
        batch.logged.some((e) => isHarvest(e.type)),
      );
    }
  }
  if (isStep(type)) {
    const isAutoflower = (await readIsAutoflower(tx, batch.phenoId)) ?? false;
    warning = orderWarning(
      type,
      stepsFor(isAutoflower),
      others.map((e) => e.type),
      before.filter((e) => !laterThatDay.includes(e)).map((e) => e.type),
      { isDateFix: true },
    );
  }

  if (pickedMove) {
    // Never only the harvest, when it's the move that was picked.
    if (move?.id !== pickedMove.id) return { error: CHANGED_SINCE };
    // Both get the picked date as it is, a guess or exact, so neither looks better known than it is.
    // The grower's reason stays on the move they picked.
    const both: Replacement[] = [
      { ...withGuess(event, guess), reason: WENT_WITH_MOVE },
      { ...withGuess(move, guess), reason },
    ];
    return { warning, movedStart, fixed: both.map((e) => ({ ...e, occurredAt })) };
  }
  const fixed: Replacement[] = [{ ...withGuess(event, guess), reason }];
  if (move) fixed.push({ ...move, reason: along?.isHarvestMove ? WENT_WITH_HARVEST : WENT_WITH_STAGE });
  return { warning, movedStart, fixed: fixed.map((e) => ({ ...e, occurredAt })) };
}

type Blocked = { id: string; name: string; reason: string };

/**
 * The message for an event a fix form picked that no longer counts (T178). Only read on that
 * error, so a normal save does no extra query. In the save's transaction, after its lock.
 */
async function missingEvent(tx: Transaction, batchId: string, eventId: string) {
  // On the batch the form was for, which owns the event in every fix today. An event carried over
  // from a split's original would need that batch's ID.
  const [void_] = await tx
    .select({ id: events.id })
    .from(events)
    .where(and(eq(events.voidsEventId, eventId), eq(events.batchId, batchId)))
    .limit(1);
  const wasVoided = void_ !== undefined;
  return { wasVoided, message: missingEventMessage(wasVoided) };
}

/**
 * Which harvest moves the grower left ticked to go along (T154), by harvest event ID, as the form
 * showed them: the move's ID, "" if it showed none, or "-" to leave that batch's move, which is
 * its only one, as it is in a bulk undo. Undefined if the box was unticked.
 */
function readHarvestMoves(formData: FormData): Map<string, string> | undefined {
  if (formData.get("withHarvestMoves") !== "on") return undefined;
  return new Map(
    formData.getAll("harvestMove").map((pair) => {
      const [eventId, moveId = ""] = String(pair).split(":");
      return [eventId, moveId];
    }),
  );
}

/**
 * The harvest to change or undo along with its move (T174), if the grower left it ticked. The form
 * sends the harvest it showed, so the save is refused if the pair changed since.
 */
function pairedHarvest(
  batch: LockedBatch,
  event: ActiveEvent,
  formData: FormData,
): { harvest?: ActiveEvent; error?: undefined } | { harvest?: undefined; error: string } {
  const shownId = String(formData.get("moveHarvest") ?? "");
  if (!shownId || event.type !== "moved") return {};
  const harvest = harvestSavedWithMove(batch.own, event);
  if (harvest?.id !== shownId) return { error: CHANGED_SINCE };
  // The same for a date and an undo: neither works after a split, and a harvest isn't a start.
  const blocker = voidBlocker(harvest.type, batch.own);
  return blocker ? { error: blocker } : { harvest };
}

/** The move a harvest's form showed, for planDateFix, or undefined if it stays where it is. */
function shownMove(harvestMoves: Map<string, string> | undefined, eventId: string) {
  const shown = harvestMoves?.get(eventId);
  if (!harvestMoves || shown === "-") return undefined;
  return { shownId: shown || undefined };
}

/**
 * Locks the picked batch and those of the ticked events, for changing the same stage event on several
 * batches at once, and checks that each is still the same event on the same day. With `kind` "move"
 * (T41b), they're moves into the same zone as the picked one on its day. `rows` are the batches that
 * passed, the picked one first, and `blocked` the ones that didn't, and why.
 */
async function lockSameStep(
  tx: Transaction,
  { batchId, eventId, alsoEventIds, timeZone, kind = "step", nearby = false, wrongZones }: {
    batchId: string;
    eventId: string;
    alsoEventIds: string[];
    timeZone: string;
    /**
     * "notes" is any event but a split or an archive, and only its notes change (T179, T200, T271). "watering" is
     * one watering's events, from lockWatering (T299), also ones on another day since a date fix.
     */
    kind?: "step" | "move" | "notes" | "watering";
    /**
     * Only the date fix passes this (T85): a harvest or dry done on a nearby day is let in too. A
     * bulk undo or zone fix never is.
     */
    nearby?: boolean;
    /** Moves into any of these count, not only the picked one's zone: a whole table (T173). */
    wrongZones?: ReadonlySet<string>;
  },
) {
  // Which batch each ticked event is on. Read without a lock: an event never moves to another batch.
  const ticked = await tx
    .select({ id: events.id, batchId: events.batchId })
    .from(events)
    .where(inArray(events.id, alsoEventIds));
  if (ticked.length < alsoEventIds.length) {
    return { error: `One of the ticked batches doesn't exist anymore. ${CHANGED_SINCE}` };
  }
  const pairs = [{ id: eventId, batchId }, ...ticked.filter((e) => e.id !== eventId)];

  // Always locked in ID order, so two saves can't each wait for a batch the other has.
  const batchIds = [...new Set(pairs.map((p) => p.batchId))].sort();
  const locked = new Map<string, Awaited<ReturnType<typeof lockBatch>>>();
  for (const id of batchIds) locked.set(id, await lockBatch(tx, id, { allowSplit: true }));
  const names = await batchNames(tx, batchIds);

  const pickedBatch = locked.get(batchId);
  if (!pickedBatch || pickedBatch.error !== undefined) {
    return { error: pickedBatch?.error ?? "That batch doesn't exist." };
  }
  const picked = pickedBatch.own.find((e) => e.id === eventId);
  if (!picked) return { error: (await missingEvent(tx, batchId, eventId)).message };
  if (kind !== "move" && !isSharedStep(picked.type) && !(kind === "notes" && takesSharedNotes(picked.type)) && !(kind === "watering" && picked.type === "watered")) {
    return { error: "Only stage events can be changed on several batches at once." };
  }
  if (kind === "move" && picked.type !== "moved") {
    return { error: "Only moves can get another zone." };
  }
  const window = kind === "watering" ? Infinity : nearby && takesNearby(picked.type) ? NEARBY_DAYS : 0;

  const rows: { id: string; name: string; batch: LockedBatch; event: ActiveEvent }[] = [];
  const blocked: Blocked[] = [];
  const seen = new Set<string>();
  for (const pair of pairs) {
    const name = names.get(pair.batchId) ?? "One of the batches";
    const block = (reason: string) => blocked.push({ id: pair.batchId, name, reason });
    if (seen.has(pair.batchId)) {
      block("Only one event per batch can be changed at once.");
      continue;
    }
    seen.add(pair.batchId);

    const batch = locked.get(pair.batchId);
    if (!batch || batch.error !== undefined) {
      block(batch?.error ?? "That batch doesn't exist.");
      continue;
    }
    const event = batch.own.find((e) => e.id === pair.id);
    if (
      !event ||
      event.type !== picked.type ||
      daysApart(timeZone, event.occurredAt, picked.occurredAt) > window ||
      (kind === "move" && (wrongZones ? !wrongZones.has(event.zoneId ?? "") : event.zoneId !== picked.zoneId))
    ) {
      block(CHANGED_SINCE);
      continue;
    }
    // An archived batch's Fix a mistake only has its notes (T158), so it's only listed for those, and
    // a form left open from before it was archived is refused, the picked batch too.
    if (kind !== "notes" && kind !== "watering" && archivedStage(batch) === "Archived") {
      block("It was archived. Unarchive it first, with the Unarchive button on its page.");
      continue;
    }
    rows.push({ id: pair.batchId, name, batch, event });
  }
  return { picked, rows, blocked, total: pairs.length };
}

/**
 * Changes the date of the same stage event on several batches at once (T57): the picked one, and
 * the ticked events of other batches, which must still be the same event on the same day. Each
 * batch is fixed like on its own. A guess never replaces an exact date (goesAlong, as for a seed
 * pop). If the new date doesn't work for one of them, none change.
 */
async function fixStepOnBatches(
  tx: Transaction,
  {
    known,
    reason,
    acceptedWarning,
    harvestMoves,
    ...ticked
  }: {
    batchId: string;
    eventId: string;
    alsoEventIds: string[];
    known: KnownDate;
    timeZone: string;
    reason: string | null;
    acceptedWarning: string;
    harvestMoves?: Map<string, string>;
    kind?: "watering";
  },
): Promise<FixDateState> {
  const { timeZone } = ticked;
  const locked = await lockSameStep(tx, { ...ticked, nearby: true });
  if (locked.error !== undefined) return { error: locked.error };
  const { picked, rows, blocked, total } = locked;

  const plans: Exclude<DateFixPlan, { error: string }>[] = [];
  const warnings: { name: string; warning: string }[] = [];
  for (const { id, name, batch, event } of rows) {
    const block = (why: string) => blocked.push({ id, name, reason: why });
    if (event !== picked && !goesAlongNearby(picked, event, timeZone)) {
      block("It has an exact date, and this one's is only a guess. Untick it.");
      continue;
    }
    const blocker = dateFixBlocker(event.type, batch.own);
    if (blocker) {
      block(blocker);
      continue;
    }
    const plan = await planDateFix(
      tx,
      batch,
      event,
      known,
      timeZone,
      reason,
      shownMove(harvestMoves, event.id),
    );
    if (plan.error !== undefined) {
      block(plan.error);
      continue;
    }
    if (plan.warning) warnings.push({ name, warning: plan.warning });
    plans.push(plan);
  }

  if (blocked.length > 0) {
    blocked.sort(byName);
    return {
      error: `Nothing was changed. ${blocked.length} of the ${total} batches can't get the new date.`,
      blocked,
    };
  }
  const warning = groupedWarning(warnings);
  if (warning && warning !== acceptedWarning) return { warning };

  // Every batch's moved start first, as for one batch, so each sorts the same way.
  await replaceInBatches(tx, plans.map((p) => p.movedStart));
  await replaceInBatches(tx, plans.map((p) => p.fixed));
  const withMovedStart = plans.filter((p) => p.movedStart.length > 0);
  return {
    ok: true,
    batchesChanged: plans.length,
    withMovedStart: withMovedStart.length,
    startMovedTo: withMovedStart.at(0)?.movedStart.at(0)?.occurredAt,
  };
}

/**
 * Fixes the date of a start, stage event, move, loss or note: voids it and logs the same event on the
 * right date, all or nothing. The date can be another guess. A start takes the batch's first move
 * along, and a stage event the move that was saved on its day for lack of a date. On a batch that
 * was split, only the start, stage events and notes can be fixed, and the batches split from it
 * pick up the new date by themselves. With `wholePop` on, a sown date changes for the whole seed pop.
 * With `alsoEventId`s, a stage event changes on those batches too (fixStepOnBatches), and with
 * `wholeWatering` a watering on every batch it's on (T299).
 */
export async function fixEventDate(formData: FormData): Promise<FixDateState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const batchId = String(formData.get("batchId") ?? "");
  const eventId = String(formData.get("eventId") ?? "");
  const date = readStepDate(formData, "right");
  const timeZone = String(formData.get("timeZone") ?? "");
  const notes = String(formData.get("notes") ?? "").trim();
  const acceptedWarning = String(formData.get("acceptedWarning") ?? "");

  if (!batchId) return { error: "Pick a batch." };
  if (!eventId) return { error: "Pick an event." };
  if (date.kind === "unknown") return { error: "Pick a valid date." };
  const known = knownDate(date, timeZone);
  if (known.error !== undefined) return { error: known.error };
  if (notes.length > MAX_NOTES_LENGTH) {
    return { error: `The reason can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }
  const alsoEventIds = [...new Set(formData.getAll("alsoEventId").map((id) => String(id)))];
  const harvestMoves = readHarvestMoves(formData);

  let result: FixDateState;
  try {
    result = await db.transaction(async (tx): Promise<FixDateState> => {
      const wholeWatering = String(formData.get("wholeWatering") ?? "");
      if (wholeWatering) {
        const water = await lockWatering(tx, { batchId, eventId, wholeWatering });
        if (water.error !== undefined) return { error: water.error };
        const others = water.rows.filter((e) => e.id !== eventId).map((e) => e.id);
        return fixStepOnBatches(tx, { batchId, eventId, alsoEventIds: others, known, timeZone, reason: notes || null, acceptedWarning, kind: "watering" });
      }
      if (alsoEventIds.length > 0) {
        return fixStepOnBatches(tx, {
          batchId,
          eventId,
          alsoEventIds,
          known,
          timeZone,
          reason: notes || null,
          acceptedWarning,
          harvestMoves,
        });
      }
      if (formData.get("wholePop") === "on") {
        return fixPopStart(tx, { batchId, eventId, known, timeZone, reason: notes || null });
      }
      const batch = await lockBatch(tx, batchId, { allowSplit: true });
      if (batch.error !== undefined) return { error: batch.error };

      const event = batch.own.find((e) => e.id === eventId);
      if (!event) return { error: (await missingEvent(tx, batchId, eventId)).message };
      const blocker =
        archivedFixBlocker(event.type, archivedStage(batch)) ??
        dateFixBlocker(event.type, batch.own);
      if (blocker) return { error: blocker };
      const { type } = event;

      if (isStart(type)) {
        const placed = placeStart(batch.own, event, known, timeZone, notes || null);
        if (placed.error !== undefined) return { error: placed.error };
        await replaceEvents(tx, batchId, placed.fixed);
        return { ok: true };
      }
      const pair = pairedHarvest(batch, event, formData);
      if (pair.error !== undefined) return { error: pair.error };
      const planned = await planDateFix(
        tx,
        batch,
        pair.harvest ?? event,
        known,
        timeZone,
        notes || null,
        pair.harvest ? { shownId: event.id } : shownMove(harvestMoves, eventId),
        pair.harvest && event,
      );
      if (planned.error !== undefined) return { error: planned.error };
      const { warning, movedStart, fixed } = planned;
      if (warning && warning !== acceptedWarning) return { warning };

      await replaceEvents(tx, batchId, movedStart);
      await replaceEvents(tx, batchId, fixed);
      return { ok: true, startMovedTo: movedStart.at(0)?.occurredAt };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("fixEventDate failed", err);
    return { error: "Couldn't change the date. Nothing was saved. Please try again." };
  }

  if (result.ok || result.error === CHANGED_SINCE) refresh();
  return result;
}

/**
 * Why a harvest can't become fresh frozen, or the other way round (T127): what was logged since would be
 * about flower that was never dried.
 */
function harvestKindBlocker(batch: LockedBatch, event: ActiveEvent): string | undefined {
  if (event.type === "frozen") return undefined;
  const others = batch.logged.filter((e) => e.id !== event.id);
  if (others.some((e) => e.type === "harvested")) return undefined;
  if (others.some((e) => e.type === "dry_done")) return "It has a dry done, which a frozen harvest doesn't. Undo that first.";
  // Hash from fresh frozen is what a harvest marked as dry by mistake would have, so it doesn't stop the fix.
  return leftBehindError(batch.logged.filter((e) => e.aspect !== "fresh_frozen" && !(e.type === "pressed" && e.aspect === "hash")), event);
}

/**
 * Fixes a batch saved as sown that was really cloned, or the other way round (T222), and a harvest to dry
 * that went into the freezer fresh, or the other way round (T127): voids the event and logs the other kind
 * on the same date, in the same place. The stage and days follow by themselves.
 */
export async function fixStartKind(formData: FormData): Promise<VoidState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const batchId = String(formData.get("batchId") ?? "");
  const eventId = String(formData.get("eventId") ?? "");
  const notes = String(formData.get("notes") ?? "").trim();
  if (!isId(batchId) || !isId(eventId)) return { error: "Pick the start or a harvest." };
  if (notes.length > MAX_NOTES_LENGTH) return { error: `The reason can't be longer than ${MAX_NOTES_LENGTH} characters.` };

  let result: VoidState;
  try {
    result = await db.transaction(async (tx): Promise<VoidState> => {
      const [found] = await tx.select({ phenoId: batches.phenoId }).from(batches).where(eq(batches.id, batchId));
      if (!found) return { error: "That batch doesn't exist." };
      // The kind decides where the strain's seed pops go on.
      await lockStrainsOf(tx, [found.phenoId]);
      const batch = await lockBatch(tx, batchId, { allowSplit: true });
      if (batch.error !== undefined) return { error: batch.error };
      const event = batch.own.find((e) => e.id === eventId);
      if (!event) return { error: (await missingEvent(tx, batchId, eventId)).message };
      const { type } = event;
      if (!isStart(type) && !isHarvest(type)) return { error: "Only how the batch started, or what a harvest was for, can be changed this way." };
      const blocker = archivedFixBlocker(type, archivedStage(batch));
      if (blocker) return { error: blocker };
      if (isHarvest(type)) {
        const kept = harvestKindBlocker(batch, event);
        if (kept) return { error: kept };
        await replaceEvents(tx, batchId, [{ ...event, type: type === "frozen" ? "harvested" : "frozen", reason: notes || null, keepsCreatedAt: true }]);
        return { ok: true };
      }
      if (batch.own.some((e) => e.type === "split")) return { error: "This batch was split. Undo the split first, then fix how it started." };
      const isSown = type === "sown";
      const onlyThatKind = batch.own.find((e) => e.type === (isSown ? "sprouted" : "rooted"));
      if (onlyThatKind) {
        return { error: isSown ? "It has a day it sprouted, which a clone doesn't. Undo that first." : "It has a day it rooted, which a seed doesn't. Undo that first." };
      }
      const [row] = await tx.select({ motherId: batches.motherBatchId }).from(batches).where(eq(batches.id, batchId));
      if (row.motherId) return { error: "It says which plant it was cut from. Take that off with Edit first." };
      await replaceEvents(tx, batchId, [{ ...event, type: isSown ? "cloned" : "sown", reason: notes || null, keepsCreatedAt: true }]);
      return { ok: true };
    });
  } catch (err) {
    console.error("fixStartKind failed", err);
    return { error: "Couldn't change it. Nothing was saved. Please try again." };
  }
  if (result.ok || result.error === CHANGED_SINCE) refresh();
  return result;
}

/** A zone's full name, e.g. "Flower room 1 · Table 2 · A1", or undefined if it doesn't exist. */
async function zoneNamed(tx: Transaction, zoneId: string): Promise<string | undefined> {
  const [zone] = await tx
    .select({ label: sql<string>`coalesce(${zones.ownLabel}, ${zones.label})`, table: tables.name, room: rooms.name })
    .from(zones)
    .innerJoin(tables, eq(zones.tableId, tables.id))
    .innerJoin(rooms, eq(tables.roomId, rooms.id))
    .where(eq(zones.id, zoneId));
  return zone && zoneName(zone.room, zone.table, zone.label);
}

/**
 * Voids a move and logs it again with another zone (T41), keeping its date, notes and "estimated"
 * tag, in its place among the batch's other events (zoneFixPlace).
 */
async function replaceMoveZone(
  tx: Transaction,
  batch: LockedBatch,
  move: ActiveEvent,
  zoneId: string,
  reason: string | null,
) {
  const { occurredAt, keepsCreatedAt } = zoneFixPlace(batch.own, move);
  await insertVoids(tx, [{ ...move, reason }]);
  await tx.insert(events).values({
    id: crypto.randomUUID(),
    replacesEventId: move.id,
    type: "moved",
    occurredAt,
    isEstimated: move.isEstimated,
    batchId: move.batchId,
    userId: DEFAULT_USER_ID,
    zoneId,
    notes: move.notes,
    // Copied inside the database, because a JavaScript date would round it.
    createdAt: keepsCreatedAt
      ? sql`(select created_at from events where id = ${move.id})`
      : sql`clock_timestamp()`,
  });
}

/**
 * Which zones a picked move's whole table has, and which spot on the right one each goes to (T173):
 * by its place in the grid, since own labels differ. For a swap (T270), the right table's moves go the
 * other way too. Locks the zones they go to, before any batch.
 */
async function sameSpots(tx: Transaction, eventId: string, tableId: string, { isSwap }: { isSwap: boolean }) {
  const wrong = alias(zones, "wrong");
  const wrongTable = tx.select({ id: wrong.tableId }).from(events).innerJoin(wrong, eq(wrong.id, events.zoneId)).where(eq(events.id, eventId));
  const wrongOnes = await tx.select({ id: zones.id, spot: zones.label, tableId: zones.tableId }).from(zones).where(inArray(zones.tableId, wrongTable));
  if (wrongOnes.length === 0) return { error: "Pick a move." };
  if (wrongOnes[0].tableId === tableId) return { error: "That's the table it's on already." };
  const zonesOn = (id: string) => tx
    .select({ id: zones.id, spot: zones.label, label: sql<string>`coalesce(${zones.ownLabel}, ${zones.label})`, table: tables.name, room: rooms.name })
    .from(zones)
    .innerJoin(tables, eq(zones.tableId, tables.id))
    .innerJoin(rooms, eq(tables.roomId, rooms.id))
    // A spot the table lost (T68) isn't there. A hidden table or room is refused below.
    .where(and(eq(zones.tableId, id), isNull(zones.hiddenAt)));
  const rightOnes = await zonesOn(tableId);
  if (rightOnes.length === 0) return { error: "That table doesn't exist." };
  const backOnes = isSwap ? await zonesOn(wrongOnes[0].tableId) : [];
  if (isSwap && backOnes.length === 0) return { error: "That table has no zones left to swap to." };
  const badZone = await zoneError(tx, [...rightOnes, ...backOnes].map((z) => z.id));
  if (badZone) return { error: badZone };
  const spots = new Map([...wrongOnes, ...(isSwap ? await tx.select({ id: zones.id, spot: zones.label, tableId: zones.tableId }).from(zones).where(eq(zones.tableId, tableId)) : [])].map((z) => [z.id, z]));
  return {
    wrongZones: new Set(spots.keys()),
    rightZone: (wrongId: string) => {
      const wrongOne = spots.get(wrongId);
      const spot = wrongOne?.spot;
      const targets = wrongOne?.tableId === tableId ? backOnes : rightOnes;
      const right = targets.find((z) => z.spot === spot);
      if (!right) return { error: `There's no ${spot} on ${tableName(targets[0].room, targets[0].table)}. Pick its zone by itself.` };
      return { id: right.id, name: zoneName(right.room, right.table, right.label) };
    },
  };
}

/**
 * Gives the same move on several batches another zone at once (T41b): the picked one, and the
 * ticked moves of other batches, which must still go to the same zone on the same day. Every check
 * is made before the first change, and each batch is then fixed like on its own. If one is
 * refused, none change. For a whole table (T173), `rightZone` gives each the same spot on another one.
 */
async function fixZoneOnBatches(
  tx: Transaction,
  {
    rightZone,
    reason,
    acceptedWarning,
    ...ticked
  }: {
    batchId: string;
    eventId: string;
    alsoEventIds: string[];
    timeZone: string;
    wrongZones?: ReadonlySet<string>;
    rightZone: (wrongId: string) => { id: string; name: string; error?: undefined } | { error: string };
    reason: string | null;
    acceptedWarning: string;
  },
): Promise<FixZoneState> {
  const locked = await lockSameStep(tx, { ...ticked, kind: "move" });
  if (locked.error !== undefined) return { error: locked.error };
  const { rows, blocked, total } = locked;

  const fixes: { batch: LockedBatch; move: ActiveEvent; zoneId: string }[] = [];
  const warnings: { name: string; warning: string }[] = [];
  for (const { id, name: batchName, batch, event } of rows) {
    // The picked one too. Split originals are let in (T51), archived batches aren't.
    const blocker =
      archivedFixBlocker(event.type, archivedStage(batch)) ?? zoneFixBlocker(event.type);
    if (blocker) {
      blocked.push({ id, name: batchName, reason: blocker });
      continue;
    }
    const right = rightZone(event.zoneId ?? "");
    if (right.error !== undefined || event.zoneId === right.id) {
      blocked.push({ id, name: batchName, reason: right.error ?? "The move already goes to that zone." });
      continue;
    }
    const warning = sameZoneWarning(batch.own, event, right.id, right.name);
    if (warning) warnings.push({ name: batchName, warning });
    fixes.push({ batch, move: event, zoneId: right.id });
  }

  if (blocked.length > 0) {
    blocked.sort(byName);
    return {
      error: `Nothing was changed. ${total === 1 ? "This batch" : `${blocked.length} of the ${total} batches`} can't get the new zone.`,
      blocked,
    };
  }
  const warning = groupedWarning(warnings);
  if (warning && warning !== acceptedWarning) return { warning };

  const types = await roomTypes(tx, fixes.flatMap(({ move, zoneId }) => [zoneId, ...(move.zoneId ? [move.zoneId] : [])]));
  const harvests = fixes.map(({ batch, move, zoneId }) =>
    zoneFixHarvest(batch, move, types.get(move.zoneId ?? ""), types.get(zoneId)),
  );
  for (const { batch, move, zoneId } of fixes) await replaceMoveZone(tx, batch, move, zoneId, reason);
  const outcomes = fixes.map(({ batch, move }) => zoneFixOutcome(batch.own, move));
  return {
    ok: true,
    batchesChanged: fixes.length,
    movedAgain: outcomes.filter((o) => o === "movedAgain").length,
    splitOriginals: outcomes.filter((o) => o === "split").length,
    stillInFlower: harvests.filter((h) => h === "notHarvested").length,
    harvestsKept: harvests.filter((h) => h && h !== "notHarvested").length,
  };
}

/**
 * Changes the zone of a move: voids it and logs the same move with the right zone, all or nothing.
 * It keeps its notes, its "estimated" tag and its place among the batch's other events, which
 * stay as they are. With `tableId`, the whole table was wrong (T173): each ticked move goes to the
 * same spot on that one.
 */
export async function fixMoveZone(formData: FormData): Promise<FixZoneState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const batchId = String(formData.get("batchId") ?? "");
  const eventId = String(formData.get("eventId") ?? "");
  const zoneId = String(formData.get("zoneId") ?? "");
  const notes = String(formData.get("notes") ?? "").trim();
  const acceptedWarning = String(formData.get("acceptedWarning") ?? "");

  if (!batchId) return { error: "Pick a batch." };
  if (!eventId) return { error: "Pick a move." };
  const tableId = String(formData.get("tableId") ?? "");
  if (tableId && !isId(tableId)) return { error: "Pick a table." };
  if (!zoneId && !tableId) return { error: "Pick a zone." };
  if (notes.length > MAX_NOTES_LENGTH) {
    return { error: `The reason can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }
  const alsoEventIds = [...new Set(formData.getAll("alsoEventId").map((id) => String(id)))];
  const timeZone = String(formData.get("timeZone") ?? "");

  let result: FixZoneState;
  try {
    result = await db.transaction(async (tx): Promise<FixZoneState> => {
      if (tableId) {
        if (!timeZone) return { error: "Pick a valid date." };
        const table = await sameSpots(tx, eventId, tableId, { isSwap: formData.get("swap") === "on" });
        if (table.error !== undefined) return { error: table.error };
        return fixZoneOnBatches(tx, { batchId, eventId, alsoEventIds, timeZone, ...table, reason: notes || null, acceptedWarning });
      }
      const zone = await zoneNamed(tx, zoneId);
      const badZone = await zoneError(tx, [zoneId]);
      if (!zone || badZone) return { error: badZone ?? "That zone doesn't exist." };
      if (alsoEventIds.length > 0) {
        if (!timeZone) return { error: "Pick a valid date." };
        return fixZoneOnBatches(tx, {
          batchId,
          eventId,
          alsoEventIds,
          timeZone,
          rightZone: () => ({ id: zoneId, name: zone }),
          reason: notes || null,
          acceptedWarning,
        });
      }
      // Split originals are let in: a move's zone can be fixed there too (T51).
      const batch = await lockBatch(tx, batchId, { allowSplit: true });
      if (batch.error !== undefined) return { error: batch.error };

      const move = batch.own.find((e) => e.id === eventId);
      if (!move) return { error: (await missingEvent(tx, batchId, eventId)).message };
      const blocker =
        archivedFixBlocker(move.type, archivedStage(batch)) ?? zoneFixBlocker(move.type);
      if (blocker) return { error: blocker };
      if (move.zoneId === zoneId) return { error: "The move already goes to that zone." };

      const warning = sameZoneWarning(batch.own, move, zoneId, zone);
      if (warning && warning !== acceptedWarning) return { warning };

      const types = await roomTypes(tx, [zoneId, ...(move.zoneId ? [move.zoneId] : [])]);
      const harvest = zoneFixHarvest(batch, move, types.get(move.zoneId ?? ""), types.get(zoneId));
      await replaceMoveZone(tx, batch, move, zoneId, notes || null);
      const outcome = zoneFixOutcome(batch.own, move);
      return {
        ok: true,
        hasLaterMove: outcome === "movedAgain",
        wasSplit: outcome === "split",
        harvest,
      };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("fixMoveZone failed", err);
    return { error: "Couldn't change the zone. Nothing was saved. Please try again." };
  }

  if (result.ok) refresh();
  return result;
}

/**
 * Gives a harvest or dry done another weight, or one it was saved without: voids it and logs it
 * again with the new weight, all or nothing. Its date, notes, "estimated" tag and place among the
 * batch's other events stay. An empty weight takes the weight off.
 */
export async function fixWeight(formData: FormData): Promise<VoidState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const batchId = String(formData.get("batchId") ?? "");
  const eventId = String(formData.get("eventId") ?? "");
  const weight = parseWeight(String(formData.get("weight") ?? ""));
  const notes = String(formData.get("notes") ?? "").trim();

  if (!batchId) return { error: "Pick a batch." };
  if (!eventId) return { error: "Pick an event." };
  if (weight.error !== undefined) return { error: weight.error };
  if (notes.length > MAX_NOTES_LENGTH) {
    return { error: `The reason can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }

  let result: VoidState;
  try {
    result = await db.transaction(async (tx): Promise<VoidState> => {
      // Split batches are let in like for a date fix: voidBlocker says what can be fixed on them.
      const batch = await lockBatch(tx, batchId, { allowSplit: true });
      if (batch.error !== undefined) return { error: batch.error };

      const event = batch.own.find((e) => e.id === eventId);
      if (!event) return { error: (await missingEvent(tx, batchId, eventId)).message };
      if (!isWeightType(event.type)) return { error: "Only a harvest or dry done has a weight." };
      const blocker =
        archivedFixBlocker(event.type, archivedStage(batch), "weight") ??
        voidBlocker(event.type, batch.own);
      if (blocker) return { error: blocker };
      const weighed = readWeighedAs(event.type, weight.grams, formData.get("weighedAs"));
      if (weighed.error !== undefined) return { error: weighed.error };
      if (event.weightGrams === weight.grams && event.weighedAs === weighed.weighedAs) {
        return {
          error:
            weight.grams === null
              ? "This event has no weight yet. Type one."
              : `The weight is already ${formatGrams(weight.grams)}, weighed that way.`,
        };
      }

      await replaceEvents(tx, batchId, [
        {
          ...event,
          weightGrams: weight.grams,
          weighedAs: weighed.weighedAs,
          reason: notes || null,
          keepsCreatedAt: true,
        },
      ]);
      return { ok: true };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("fixWeight failed", err);
    return { error: "Couldn't change the weight. Nothing was saved. Please try again." };
  }

  if (result.ok) refresh();
  return result;
}

/**
 * Gives a height event another height (T25): voids it and logs it again. Its date, notes, "estimated"
 * tag and place stay. Also on an archived batch or a split original, like a note's text.
 */
export async function fixHeight(formData: FormData): Promise<VoidState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const batchId = String(formData.get("batchId") ?? "");
  const eventId = String(formData.get("eventId") ?? "");
  const height = parseHeight(String(formData.get("height") ?? ""));
  const notes = String(formData.get("notes") ?? "").trim();

  if (!batchId) return { error: "Pick a batch." };
  if (!eventId) return { error: "Pick an event." };
  if (height.error !== undefined) return { error: height.error };
  if (notes.length > MAX_NOTES_LENGTH) {
    return { error: `The reason can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }

  let result: VoidState;
  try {
    result = await db.transaction(async (tx): Promise<VoidState> => {
      const batch = await lockBatch(tx, batchId, { allowSplit: true });
      if (batch.error !== undefined) return { error: batch.error };
      const event = batch.own.find((e) => e.id === eventId);
      if (!event) return { error: (await missingEvent(tx, batchId, eventId)).message };
      if (event.type !== "height") return { error: "Only a height can be changed this way." };
      if (event.heightCm === height.cm) {
        return { error: `The height is already ${formatHeight(height.cm)}.` };
      }
      await replaceEvents(tx, batchId, [
        { ...event, heightCm: height.cm, reason: notes || null, keepsCreatedAt: true },
      ]);
      return { ok: true };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("fixHeight failed", err);
    return { error: "Couldn't change the height. Nothing was saved. Please try again." };
  }

  if (result.ok) refresh();
  return result;
}

/** Gives a jar another name on everything logged on it since the harvest (T336). */
export async function renameJar(formData: FormData): Promise<VoidState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const get = (name: string) => String(formData.get(name) ?? "");
  const batchId = get("batchId");
  if (!isId(batchId)) return { error: "Pick a batch." };
  let result: VoidState;
  try {
    result = await db.transaction(async (tx): Promise<VoidState> => {
      const batch = await lockBatch(tx, batchId);
      if (batch.error !== undefined) return { error: batch.error };
      const renamed = renamedJar(batch.own, get("jar"), get("name"));
      if (renamed.error !== undefined) return { error: renamed.error };
      await replaceEvents(tx, batchId, renamed.events.map((e) => ({ ...e, reason: "Jar renamed", keepsCreatedAt: true })));
      return { ok: true };
    });
  } catch (err) {
    console.error("renameJar failed", err);
    return { error: "Couldn't rename it. Nothing was saved. Please try again." };
  }
  if (result.ok) refresh();
  return result;
}

/**
 * Changes what a rating, problem, training or response says (T26, T116, T27), e.g. another number or
 * pest, how a dry done was judged (T89), a weight after the harvest (T88, T81), or a smoke review (T29): voids it and logs it again. Its date, notes, "estimated" tag and place stay, and so does what
 * answers it. Also on an archived batch or a split original, like a note's text.
 */
export async function fixDetails(formData: FormData): Promise<VoidState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const batchId = String(formData.get("batchId") ?? "");
  const eventId = String(formData.get("eventId") ?? "");
  const notes = String(formData.get("notes") ?? "").trim();

  if (!batchId) return { error: "Pick a batch." };
  if (!eventId) return { error: "Pick an event." };
  if (notes.length > MAX_NOTES_LENGTH) {
    return { error: `The reason can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }

  let result: VoidState;
  try {
    result = await db.transaction(async (tx): Promise<VoidState> => {
      // Before the batch is locked: a watering locks all of its batches, in ID order (T283).
      const [water] = isId(eventId) ? await tx.select({ id: events.wateringId }).from(events).where(eq(events.id, eventId)) : [];
      if (water?.id) return fixWatering(tx, formData);
      const batch = await lockBatch(tx, batchId, { allowSplit: true });
      if (batch.error !== undefined) return { error: batch.error };
      const event = batch.own.find((e) => e.id === eventId);
      if (!event) return { error: (await missingEvent(tx, batchId, eventId)).message };
      const get = (name: string) => String(formData.get(name) ?? "");
      if (event.type === "smoke_review") {
        const smoke = readSmoke(formData);
        if (smoke.error !== undefined) return { error: smoke.error };
        if (sameReview(event, smoke.value)) return { error: "That's what it says already." };
        await replaceEvents(tx, batchId, [{ ...event, ...smoke.value, reason: notes || null, keepsCreatedAt: true }]);
        return { ok: true };
      }
      if (event.type === "dry_done" || event.type === "jar" || isDryWeight(event.type) || isExtract(event.type)) {
        const dry = isExtract(event.type) ? readExtract(event.type, get) : event.type === "jar" ? readJar(formData) : readDry(event.type, get);
        if (dry.error !== undefined) return { error: dry.error };
        if (event.type === "jar") {
          const timeZone = String(formData.get("timeZone") ?? "") || "UTC";
          const others = batch.own.filter((e) => e.id !== eventId);
          const blocker =
            unfilledError([dry.value as JarFields], others, dayIn(timeZone, event.occurredAt), timeZone) ??
            strandedJarError([...others, { ...event, ...dry.value }], timeZone);
          if (blocker) return { error: blocker };
        }
        const changed = { ...event, ...dry.value };
        const isSame = (Object.keys(dry.value) as (keyof typeof dry.value)[]).every((k) => changed[k] === event[k]);
        if (isSame) return { error: "That's what it says already." };
        await replaceEvents(tx, batchId, [{ ...changed, reason: notes || null, keepsCreatedAt: true }]);
        return { ok: true };
      }
      const [target] = event.followsEventId
        ? await tx
            .select({ type: events.type, detail: events.detail })
            .from(events)
            .where(eq(events.id, event.followsEventId))
        : [];
      const read = readFixedDetails(event, target && followable(target), get);
      if (read.error !== undefined) return { error: read.error };
      const { detail, score, cloudyPercent = null, plantPart = null } = read.value;
      if (detail === event.detail && score === event.score && cloudyPercent === event.cloudyPercent && plantPart === event.plantPart) return { error: "That's what it says already." };
      await replaceEvents(tx, batchId, [
        { ...event, detail, score, cloudyPercent, plantPart, reason: notes || null, keepsCreatedAt: true },
      ]);
      return { ok: true };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("fixDetails failed", err);
    return { error: "Couldn't change it. Nothing was saved. Please try again." };
  }

  // Reopened after "changed since", the form has to show what it is now.
  if (result.ok || result.error === CHANGED_SINCE) refresh();
  return result;
}

/**
 * Gives a note other tags (T61), or none: voids it and logs it again with them. Its text, date,
 * "estimated" tag and place stay. Also on an archived batch or a split original, like its text.
 */
export async function fixNoteTags(formData: FormData): Promise<VoidState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const batchId = String(formData.get("batchId") ?? "");
  const eventId = String(formData.get("eventId") ?? "");
  const tagIds = readTagIds(formData);
  const notes = String(formData.get("notes") ?? "").trim();

  if (!batchId) return { error: "Pick a batch." };
  if (!eventId) return { error: "Pick an event." };
  if (notes.length > MAX_NOTES_LENGTH) {
    return { error: `The reason can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }

  const alsoEventIds = [...new Set(formData.getAll("alsoEventId").map((id) => String(id)))];
  const timeZone = String(formData.get("timeZone") ?? "");
  if (alsoEventIds.length > 0 && pickedTime("2000-01-01", timeZone).error !== undefined) {
    return { error: "Couldn't read your time zone. Reload the page and try again." };
  }

  let result: VoidState;
  try {
    result = await db.transaction(async (tx): Promise<VoidState> => {
      if (alsoEventIds.length > 0) {
        const same = await lockSameNotes(tx, { batchId, eventId, alsoEventIds, timeZone });
        if (same.error !== undefined) return same;
        if (sameTags(same.picked.tagIds, tagIds)) return { error: "The notes already have those tags." };
        const tagError = await checkTags(tx, tagIds, same.picked.tagIds);
        if (tagError) return { error: tagError };
        await replaceInBatches(tx, same.rows.map(({ event }) => [{ ...event, tagIds, reason: notes || null, keepsCreatedAt: true }]));
        return { ok: true, batchesFixed: same.rows.length };
      }
      const batch = await lockBatch(tx, batchId, { allowSplit: true });
      if (batch.error !== undefined) return { error: batch.error };
      const event = batch.own.find((e) => e.id === eventId);
      if (!event) return { error: (await missingEvent(tx, batchId, eventId)).message };
      if (event.type !== "note") return { error: "Only a note has tags." };
      if (sameTags(event.tagIds, tagIds)) {
        return { error: tagIds.length > 0 ? "The note already has those tags." : "The note has no tags yet. Tick one." };
      }
      const tagError = await checkTags(tx, tagIds, event.tagIds);
      if (tagError) return { error: tagError };
      await replaceEvents(tx, batchId, [
        { ...event, tagIds, reason: notes || null, keepsCreatedAt: true },
      ]);
      return { ok: true };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was picked.
    console.error("fixNoteTags failed", err);
    return { error: "Couldn't change the tags. Nothing was saved. Please try again." };
  }

  if (result.ok) refresh();
  return result;
}

/** An event's notes with `text` under them (T172), or why it doesn't fit. */
function notesWith(
  event: ActiveEvent,
  text: string,
): { notes: string | null; error?: undefined } | { error: string } {
  const notes = withAddedText(event, text);
  if (!notes || notes.length <= MAX_NOTES_LENGTH) return { notes };
  const room = MAX_NOTES_LENGTH - (notes.length - text.length);
  return {
    error:
      room > 0
        ? `You can add up to ${room} more characters.`
        : "There's no room left in these notes. Change them with \"Wrong notes\" instead.",
  };
}

/**
 * Adds the same follow-up to the same stage event's notes on several batches (T179), e.g. after a
 * feed: under each one's own notes, as if it was added to one by one. If one is refused, none
 * change.
 */
async function addNotesOnBatches(
  tx: Transaction,
  { text, reason, ...ticked }: {
    batchId: string;
    eventId: string;
    alsoEventIds: string[];
    timeZone: string;
    text: string;
    reason: string | null;
  },
): Promise<VoidState> {
  const locked = await lockSameStep(tx, { ...ticked, kind: "notes" });
  if (locked.error !== undefined) return { error: locked.error };
  const { rows, blocked, total } = locked;

  const changes: Replacement[][] = [];
  for (const { id, name, event } of rows) {
    const added = notesWith(event, text);
    if (added.error !== undefined) blocked.push({ id, name, reason: added.error });
    else changes.push([{ ...event, notes: added.notes, reason, keepsCreatedAt: true }]);
  }
  if (blocked.length > 0) {
    blocked.sort(byName);
    return {
      error: `Nothing was added. It doesn't work for ${blocked.length} of the ${total} batches.`,
      blocked,
    };
  }
  await replaceInBatches(tx, changes);
  return { ok: true, batchesAdded: changes.length };
}

/**
 * Makes the same change to the notes of several batches (T200), e.g. a typo in a follow-up added to
 * a whole table: the picked one gets the typed text, and the others only the lines that changed in
 * it. If one can't, none change.
 */
async function fixNotesOnBatches(
  tx: Transaction,
  { text, reason, ...ticked }: Parameters<typeof addNotesOnBatches>[1],
): Promise<VoidState> {
  const locked = await lockSameStep(tx, { ...ticked, kind: "notes" });
  if (locked.error !== undefined) return { error: locked.error };
  const { picked, rows, blocked, total } = locked;
  const change = lineChange(splitNotes(picked).own ?? "", text);
  if (!change) return { error: "No line was changed, so there's nothing to change on the other batches. To add one, pick Add to notes." };

  const changes: Replacement[][] = [];
  for (const { id, name, event } of rows) {
    const right = event.id === picked.id ? text : withLineChange(splitNotes(event).own ?? "", change);
    const notes = right === undefined ? null : withOwnText(event, right);
    const reasonNot =
      right === undefined
        ? "Its notes don't have that line now, or have it more than once."
        : event.type === "note" && !right
          ? "That's all its note says. Use Remove note for that."
          : (notes?.length ?? 0) > MAX_NOTES_LENGTH
            ? "There's no room for it in these notes."
            : undefined;
    if (reasonNot) blocked.push({ id, name, reason: reasonNot });
    else changes.push([{ ...event, notes, reason, keepsCreatedAt: true }]);
  }
  if (blocked.length > 0) {
    blocked.sort(byName);
    return { error: `Nothing was changed. It doesn't work for ${blocked.length} of the ${total} batches.`, blocked };
  }
  await replaceInBatches(tx, changes);
  return { ok: true, batchesFixed: changes.length };
}

/**
 * The same note on several batches (T200), e.g. from Note several: the picked one and the ticked ones,
 * which must still say the same. For other tags, or to remove them all. If one can't, none change.
 */
async function lockSameNotes(tx: Transaction, ticked: { batchId: string; eventId: string; alsoEventIds: string[]; timeZone: string }) {
  const locked = await lockSameStep(tx, { ...ticked, kind: "notes" });
  if (locked.error !== undefined) return { error: locked.error };
  const { picked, rows, blocked, total } = locked;
  // Never a harvest or another stage event, which "notes" lets in.
  if (picked.type !== "note") return { error: "Only a note can be changed this way." };
  for (const { id, name, event } of rows) {
    if (!isSameText(event.notes, picked.notes) || !sameTags(event.tagIds, picked.tagIds)) blocked.push({ id, name, reason: CHANGED_SINCE });
  }
  if (blocked.length > 0) {
    blocked.sort(byName);
    return { error: `Nothing was changed. ${blocked.length} of the ${total} batches don't have the same note now.`, blocked };
  }
  return { picked, rows };
}

/**
 * Gives a note new text (T58), or any other event new notes (T163): voids it and logs it again
 * with the grower's new text, all or nothing. Its date, "estimated" tag with how the date was
 * guessed, place among the batch's other events, zone, count and weight stay. Also on an archived
 * batch (T158) or a split original, since nothing but the notes changes. A split's and an
 * archive's too (T171): the new one is there at the same moment, so it never counts as undone.
 */
export async function fixNoteText(formData: FormData): Promise<VoidState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const batchId = String(formData.get("batchId") ?? "");
  const eventId = String(formData.get("eventId") ?? "");
  // One kind of line break, so an addition is found as one on the timeline (T172).
  const text = String(formData.get("text") ?? "").replaceAll("\r\n", "\n").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  // "add" puts the text under the event's notes instead of in their place (T172).
  const isAdd = formData.get("mode") === "add";

  if (!batchId) return { error: "Pick a batch." };
  if (!eventId) return { error: "Pick an event." };
  // The box starts with today's date, so that alone is nothing typed.
  if (isAdd && (!text || isOnlyDayPrefix(text))) return { error: "Type what to add." };
  const alsoEventIds = [...new Set(formData.getAll("alsoEventId").map((id) => String(id)))];
  const timeZone = String(formData.get("timeZone") ?? "");
  if (alsoEventIds.length > 0 && pickedTime("2000-01-01", timeZone).error !== undefined) {
    return { error: "Couldn't read your time zone. Reload the page and try again." };
  }
  if (notes.length > MAX_NOTES_LENGTH) {
    return { error: `The reason can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }

  let result: VoidState;
  try {
    result = await db.transaction(async (tx): Promise<VoidState> => {
      if (alsoEventIds.length > 0) {
        return (isAdd ? addNotesOnBatches : fixNotesOnBatches)(tx, {
          batchId,
          eventId,
          alsoEventIds,
          timeZone,
          text,
          reason: notes || null,
        });
      }
      // The batches a split made get its new version, so they're locked too. In ID order, like undoSplit.
      await tx
        .select({ id: batches.id })
        .from(batches)
        .where(or(eq(batches.id, batchId), eq(batches.splitEventId, eventId)))
        .orderBy(asc(batches.id))
        .for("update");
      // Split batches are let in: only the notes change.
      const batch = await lockBatch(tx, batchId, { allowSplit: true });
      if (batch.error !== undefined) return { error: batch.error };

      const event = batch.own.find((e) => e.id === eventId);
      if (!event) {
        const { wasVoided, message } = await missingEvent(tx, batchId, eventId);
        // Fixed elsewhere since the form opened, so it was logged again under a new ID.
        return {
          error:
            isAdd && wasVoided
              ? "These notes changed since the form opened, maybe on another device. " +
                "Close this and open it again to add to them."
              : message,
        };
      }
      const isNote = event.type === "note";
      // A note is only its text, so it can't be emptied. Other events' notes are optional (T163).
      if (isNote && !text) return { error: "Type the note's right text." };
      if (isAdd) {
        const added = notesWith(event, text);
        if (added.error !== undefined) return { error: added.error };
        await replaceEvents(tx, batchId, [
          { ...event, notes: added.notes, reason: notes || null, keepsCreatedAt: true },
        ]);
        return { ok: true };
      }
      if ((splitNotes(event).own ?? "").trim() === text) {
        if (isNote) return { error: "The note already says that." };
        return { error: text ? "Those notes are already there." : "This has no notes to take off." };
      }
      // With the line on how its date was guessed, which the grower doesn't type.
      const newNotes = withOwnText(event, text);
      if (newNotes && newNotes.length > MAX_NOTES_LENGTH) {
        const most = MAX_NOTES_LENGTH - (newNotes.length - text.length);
        return {
          error: `${isNote ? "The note" : "The notes"} can't be longer than ${most} characters.`,
        };
      }

      await replaceEvents(tx, batchId, [
        { ...event, notes: newNotes, reason: notes || null, keepsCreatedAt: true },
      ]);
      return { ok: true };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("fixNoteText failed", err);
    return { error: "Couldn't change the notes. Nothing was saved. Please try again." };
  }

  if (result.ok) refresh();
  return result;
}

/** Brings an archived batch back by voiding its archive event. */
export async function unarchiveBatch(batchId: string): Promise<VoidState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!batchId) return { error: "Pick a batch." };

  let result: VoidState;
  try {
    result = await db.transaction(async (tx): Promise<VoidState> => {
      const batch = await lockBatch(tx, batchId);
      if (batch.error !== undefined) return { error: batch.error };
      if (batchStatus(batch.startingPlantCount, batch.logged).stage !== "Archived") {
        return { error: "That batch isn't archived." };
      }

      // Every archive event, in case it was archived twice. Voiding one would leave it archived.
      const archives = batch.own.filter((e) => e.type === "archived");
      await insertVoids(
        tx,
        archives.map((e) => ({ ...e, reason: null })),
      );
      return { ok: true };
    });
  } catch (err) {
    console.error("unarchiveBatch failed", err);
    return { error: "Couldn't unarchive the batch. Please try again." };
  }

  if (result.ok) refresh();
  return result;
}

export type UpdatePhenoSexState = {
  error?: string;
  /** What was saved. */
  done?: string;
  /** Not saved: batches would leave the lists or come back. Send `key` back as acceptedKey to save. */
  question?: string;
  key?: string;
  /** With a question about more than one batch coming back (T269): untick the ones that stay archived. */
  comingBack?: { id: string; name: string }[];
  /** Not saved: the batches the archive doesn't fit on, and why. */
  blocked?: { id: string; name: string; reason: string }[];
};

/**
 * Marks phenos as male or female, or as not known again (T124), all or nothing. Marking one male
 * archives its current batches on the picked day, unless that's off in Settings. If it isn't male
 * after all, the batches that archived come back, whatever the setting is now, but for the ones the
 * grower says to leave (T269). Both ask first. A
 * batch the grower archived is left alone.
 */
export async function updatePhenoSex(formData: FormData): Promise<UpdatePhenoSexState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  // More than one for a whole room (T229).
  const strainIds = [...new Set(formData.getAll("strainId").map(String))];
  const picked = String(formData.get("sex") ?? "");
  const shown = readPhenosAsShown(formData.getAll("pheno").map(String));
  const day = String(formData.get("date") ?? "");
  const timeZone = String(formData.get("timeZone") ?? "");
  const acceptedKey = String(formData.get("acceptedKey") ?? "");
  const staying = new Set(formData.getAll("stay").map(String));
  if (strainIds.length === 0 || !strainIds.every(isId)) return { error: "Unknown strain." };
  if (picked !== "unknown" && !isPhenoSex(picked)) return { error: "Pick male, female or not known." };
  if (typeof shown === "string") return { error: shown };
  const sex: PhenoSex | null = isPhenoSex(picked) ? picked : null;
  // When it showed (T226). Left empty is fine: nobody knows any more.
  const seenOn = sex ? String(formData.get("seenOn") ?? "") : "";
  const seen = seenOn ? pickedTime(seenOn, timeZone) : undefined;
  if (seen?.error !== undefined) return { error: seen.error };

  let result: UpdatePhenoSexState & { isStale?: boolean };
  try {
    result = await db.transaction(async (tx): Promise<typeof result> => {
      const strainNames = await tx
        .select({ id: strains.id, name: strains.name })
        .from(strains)
        .where(inArray(strains.id, strainIds))
        .orderBy(asc(strains.id))
        .for("update");
      if (strainNames.length < strainIds.length) return { error: "That strain doesn't exist." };
      const found = await tx
        .select({ id: phenos.id, number: phenos.number, sex: phenos.sex, strainId: phenos.strainId })
        .from(phenos)
        .where(
          and(
            inArray(phenos.strainId, strainIds),
            inArray(
              phenos.id,
              shown.map((p) => p.id),
            ),
          ),
        )
        .orderBy(asc(phenos.id))
        // Not "update": a split needs its pheno while it holds its batch.
        .for("no key update");
      if (
        found.length !== shown.length ||
        found.some((p) => p.sex !== shown.find((s) => s.id === p.id)?.sex)
      ) {
        return {
          error: "Some of those phenos were changed since this form opened, maybe on another device. Nothing was saved. Check them and save again.",
          isStale: true,
        };
      }
      // One that's male already is left alone, so a batch brought back by hand isn't archived again.
      const changed = found.filter((p) => p.sex !== sex);
      if (changed.length === 0) return { error: "They're already marked that way." };
      const { archivesMales } = await lockSettings(tx, "share");

      const strainOf = (p: { strainId: string }) => strainNames.find((s) => s.id === p.strainId)?.name;
      const phenoName = (p?: (typeof found)[number]) => (p ? `${strainIds.length > 1 ? `${strainOf(p)} ` : ""}#${p.number}` : "");
      const isArchiving = sex === "male" && archivesMales;
      const from = isArchiving ? changed : changed.filter((p) => p.sex === "male");
      const ids = from.length > 0 ? await lockPhenoBatches(tx, from.map((p) => p.id)) : [];
      const names = ids.length > 0 ? await batchNames(tx, ids) : new Map<string, string>();
      const rows = ids.length > 0
        ? await tx.select({ id: batches.id, phenoId: batches.phenoId, isMother: batches.isMother }).from(batches).where(inArray(batches.id, ids))
        : [];
      const affected: (SexBatch & { id: string; archiveIds: string[] })[] = [];
      const archives: { batchId: string; occurredAt: Date }[] = [];
      const movedStarts: Replacement[][] = [];
      const voids: { batchId: string; id: string; reason: string }[] = [];
      const blocked: { id: string; name: string; reason: string }[] = [];

      // The app's own archives, by their first version, since their notes can be fixed (T171).
      const savedArchives = ids.length > 0
        ? await tx.select({ id: events.id, notes: events.notes, replaces: events.replacesEventId }).from(events).where(and(inArray(events.batchId, ids), eq(events.type, "archived")))
        : [];
      const archiveVersions = new Map(savedArchives.map((e) => [e.id, e.replaces]));
      const maleArchives = new Set(savedArchives.filter((e) => e.notes === MALE_ARCHIVE_NOTE).map((e) => e.id));

      const pickedDay = isArchiving && ids.length > 0 ? pickedTime(day, timeZone) : undefined;
      for (const id of ids) {
        const batch = await lockBatch(tx, id, { allowSplit: true });
        // From an undone split, or split since: its plants are in other batches of the pheno.
        if (batch.error !== undefined || batch.own.some((e) => e.type === "split")) continue;
        const status = batchStatus(batch.startingPlantCount, batch.logged);
        const row = rows.find((r) => r.id === id);
        const name = names.get(id) ?? "One of the batches";
        const about = {
          id,
          name,
          pheno: phenoName(from.find((p) => p.id === row?.phenoId)),
          plantCount: status.plantCount,
          isMother: row?.isMother ?? false,
          isDrying: status.stage === "Drying" || status.stage === "Dried",
        };

        if (!isArchiving) {
          const own = batch.own.filter((e) => e.type === "archived");
          if (status.stage !== "Archived" || own.some((e) => !maleArchives.has(rootId(e.id, archiveVersions)))) continue;
          const changedNotes = own.flatMap((e) => (e.notes === MALE_ARCHIVE_NOTE ? [] : [e.notes ?? ""]));
          affected.push({ ...about, changedNotes, archiveIds: own.map((e) => e.id) });
          voids.push(...own.map((e) => ({ batchId: id, id: e.id, reason: NO_LONGER_MALE })));
          continue;
        }
        if (status.stage === "Archived") continue;
        if (pickedDay?.error !== undefined || !pickedDay) {
          // Also from a form that didn't ask, e.g. the setting was changed since: draws it again.
          return {
            error: `Marking them male also archives their plants. Pick the day. ${pickedDay?.error ?? ""}`.trim(),
            isStale: true,
          };
        }
        const placed = placeAmong(batch.logged, batch.splitAt, {
          day,
          timeZone,
          pickedAt: pickedDay.occurredAt,
          what: "archive",
        });
        if (placed.error !== undefined) {
          blocked.push({ id, name, reason: placed.error });
          continue;
        }
        // Otherwise the later stage would still decide, and the batch would stay on the list.
        const later = placed.after.find((e) => changesStage(e.type));
        if (later) {
          blocked.push({
            id,
            name,
            reason: `${EVENT_NAMES[later.type]} is logged on ${formatCalendarDay(dayIn(timeZone, later.occurredAt))}, which is later.`,
          });
          continue;
        }
        affected.push({ ...about, archiveIds: [] });
        archives.push({ batchId: id, occurredAt: placed.occurredAt });
        if (placed.movedStart.length > 0) {
          movedStarts.push(placed.movedStart.map((e) => ({ ...e, batchId: id })));
        }
      }

      // Every check comes before the first change.
      if (blocked.length > 0) {
        return { error: "That day doesn't work for every batch. Nothing was saved. Pick a later day.", blocked };
      }
      if (affected.length > 0) {
        const key = sexQuestionKey(
          isArchiving ? "archive" : "bring back",
          // With the archives by ID: a notes fix changes those, and a browser would change line breaks in notes.
          affected.map((b) => [b.id, ...b.archiveIds].join(" ")),
          isArchiving ? day : "",
          movedStarts.length,
        );
        if (key !== acceptedKey) {
          const sorted = affected.toSorted(byName);
          return {
            question: isArchiving ? archiveQuestion(sorted, movedStarts.length) : bringBackQuestion(sorted),
            key,
            comingBack: isArchiving || sorted.length === 1 ? undefined : sorted.map(({ id, name }) => ({ id, name })),
          };
        }
      }

      await tx
        .update(phenos)
        .set({ sex, sexSeenOn: seenOn || null })
        .where(
          inArray(
            phenos.id,
            changed.map((p) => p.id),
          ),
        );
      await replaceInBatches(tx, movedStarts);
      const back = voids.filter((v) => !staying.has(v.batchId));
      if (back.length > 0) await insertVoids(tx, back);
      if (archives.length > 0) {
        await tx.insert(events).values(
          archives.map((e) => ({
            ...e,
            id: crypto.randomUUID(),
            type: "archived" as const,
            userId: DEFAULT_USER_ID,
            notes: MALE_ARCHIVE_NOTE,
            // The real clock, not now(), which is from before any wait for the locks above.
            createdAt: sql`clock_timestamp()`,
          })),
        );
      }
      const list = [...Map.groupBy(changed, strainOf)].map(
        ([strain, its]) => `${strainIds.length > 1 ? `${strain} ` : ""}${numberList(its.map((p) => p.number))}`,
      );
      const marked = `${list.join("; ")} marked as ${sex ?? "not known"}.`;
      const saved = affected.filter((b) => isArchiving || !staying.has(b.id)).length;
      const count = `${saved} ${saved === 1 ? "batch" : "batches"}`;
      if (saved === 0) return { done: marked };
      return { done: `${marked} ${isArchiving ? `Archived ${count}` : `Brought back ${count}`}.` };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps its ticks.
    console.error("updatePhenoSex failed", err);
    return { error: "Couldn't save that. Nothing was changed. Please try again." };
  }

  if (result.done || result.isStale) refresh();
  return result;
}

/**
 * Splits a batch into 2 or more new ones that share out all the plants it has left. Saves a
 * "split" event on the original, then each new batch with its first "moved" event, all or nothing.
 */
export async function splitBatch(input: SplitInput): Promise<SplitState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  // The types above aren't checked when the browser calls this, so read every value safely.
  const batchId = String(input?.batchId ?? "");
  const day = String(input?.date ?? "");
  const timeZone = String(input?.timeZone ?? "");
  const notes = String(input?.notes ?? "").trim();
  const parts = (Array.isArray(input?.parts) ? input.parts : []).map((p) => ({
    label: String(p?.label ?? "").trim(),
    plantCount: Number(p?.plantCount),
    isMother: p?.isMother === true,
    zoneId: String(p?.zoneId ?? ""),
    harvest: typeof p?.harvest === "boolean" ? p.harvest : undefined,
    weight: String(p?.weight ?? ""),
    weighedAs: p?.weighedAs,
  }));
  const { occurredAt: pickedAt, error: dateError } = pickedTime(day, timeZone);

  if (!batchId) return { error: "Pick a batch." };
  if (parts.length < 2) return { error: "Split the batch into at least 2 new batches." };
  if (parts.some((p) => !p.label)) return { error: "Every new batch needs a label." };
  if (parts.some((p) => !Number.isInteger(p.plantCount) || p.plantCount < 1)) {
    return { error: "Every new batch needs a whole number of plants, 1 or more." };
  }
  if (parts.some((p) => !p.zoneId)) return { error: "Pick a zone for every new batch." };
  if (new Set(parts.map((p) => p.label.toLowerCase())).size < parts.length) {
    return { error: "Every new batch needs a different label." };
  }
  if (dateError !== undefined) return { error: dateError };
  if (notes.length > MAX_NOTES_LENGTH) {
    return { error: `Notes can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  }
  const weighed: ((typeof parts)[number] & { grams: number | null; how: WeighedAs | null })[] = [];
  for (const p of parts) {
    const weight = parseWeight(p.weight);
    if (weight.error !== undefined) return { error: `${p.label}: ${weight.error}` };
    if (weight.grams !== null && !p.harvest) {
      return { error: `${p.label}: a weight was typed, but it isn't being harvested.` };
    }
    const as = readWeighedAs("harvested", weight.grams, p.weighedAs);
    if (as.error !== undefined) return { error: `${p.label}: ${as.error}` };
    weighed.push({ ...p, grams: weight.grams, how: as.weighedAs });
  }

  let result: SplitState;
  try {
    result = await db.transaction(async (tx): Promise<SplitState> => {
      const badZone = await zoneError(tx, parts.map((p) => p.zoneId));
      if (badZone) return { error: badZone };
      const placed = await placeEvent(tx, { batchId, day, timeZone, pickedAt, what: "split" });
      if (placed.error !== undefined) return { error: placed.error };
      const { phenoId, startingPlantCount, runId, joinedRunAt, occurredAt, movedStart, logged, after } = placed;

      // The new batches carry on from all of the original's events, so it must come last.
      // A guessed start that had to move back was later than the split too.
      if (after.length > 0 || movedStart.length > 0) {
        return { error: "The split can't be before the batch's latest event." };
      }
      const { stage, plantCount } = batchStatus(startingPlantCount, logged);
      if (stage === "Archived") return { error: "That batch is archived." };
      if (!canBeSplit(logged)) {
        return { error: "A harvested batch can't be split, since its weights belong to it alone." };
      }
      const total = parts.reduce((sum, p) => sum + p.plantCount, 0);
      if (total !== plantCount) {
        return {
          error: `The new batches add up to ${total}, but this batch has ${plantCount} ${plantCount === 1 ? "plant" : "plants"} left.`,
        };
      }

      const existing = await tx
        .select({ label: batches.label })
        .from(batches)
        .where(eq(batches.phenoId, phenoId));
      const taken = new Set(existing.map((b) => b.label.toLowerCase()));
      const clash = parts.find((p) => taken.has(p.label.toLowerCase()));
      if (clash) {
        return {
          error: `This pheno already has a batch labeled "${clash.label}". Labels from an undone split stay taken.`,
        };
      }

      // A new batch going into a drying room while in flower was probably cut the same day (T153). The
      // form asks for each one, so an answer that doesn't fit means it was open while the stage or
      // the room's type changed.
      const types = await roomTypes(tx, parts.map((p) => p.zoneId));
      for (const p of parts) {
        const asks = splitAsksForHarvest(stage, types.get(p.zoneId));
        if (asks && p.harvest === undefined) {
          return {
            error: `"${p.label}" is going into a drying room or freezer while it's in flower. Pick if it's being harvested, then save again.`,
            isStale: true,
          };
        }
        if (!asks && p.harvest) {
          return {
            error: `"${p.label}" can't be harvested with this split any more: the batch isn't in flower now, or that room isn't for harvests. Nothing was saved. Check it and save again.`,
            isStale: true,
          };
        }
      }

      const splitEventId = crypto.randomUUID();
      const newBatches = weighed.map((p) => ({ ...p, id: crypto.randomUUID() }));
      await tx.insert(events).values({
        id: splitEventId,
        type: "split",
        occurredAt,
        batchId,
        userId: DEFAULT_USER_ID,
        notes: notes || null,
        // The real clock, not now(), which is from before any wait for the lock above.
        createdAt: sql`clock_timestamp()`,
      });
      await tx.insert(batches).values(
        newBatches.map((b) => ({
          id: b.id,
          phenoId,
          label: b.label,
          startingPlantCount: b.plantCount,
          isMother: b.isMother,
          splitEventId,
          // The same plants, so they stay in its run (T15).
          runId,
          joinedRunAt,
        })),
      );
      // The same for its hunts (T305).
      await copyHunts(tx, batchId, newBatches.map((b) => b.id));
      await copyPastRuns(tx, batchId, newBatches.map((b) => b.id));
      // On the new batch only, never the original. At the same time as its move but saved before it,
      // like "Harvest and move" (T79), so the two are found as a pair (`moveSavedWithHarvest`).
      const harvested = newBatches.filter((b) => b.harvest);
      if (harvested.length > 0) {
        await tx.insert(events).values(
          harvested.map((b) => ({
            id: crypto.randomUUID(),
            type: types.get(b.zoneId) === "freezer" ? ("frozen" as const) : ("harvested" as const),
            occurredAt,
            batchId: b.id,
            userId: DEFAULT_USER_ID,
            weightGrams: b.grams,
            weighedAs: b.how,
            createdAt: sql`clock_timestamp()`,
          })),
        );
      }
      await tx.insert(events).values(
        newBatches.map((b) => ({
          id: crypto.randomUUID(),
          type: "moved" as const,
          occurredAt,
          batchId: b.id,
          userId: DEFAULT_USER_ID,
          zoneId: b.zoneId,
          createdAt: sql`clock_timestamp()`,
        })),
      );
      return { ok: true };
    });
  } catch (err) {
    // Only if another batch took the label after the check above.
    if (isUniqueViolation(err, "batches_pheno_id_label_unique")) {
      return { error: "This pheno already has a batch with one of those labels." };
    }
    // Returned instead of thrown so the form keeps what was typed.
    console.error("splitBatch failed", err);
    return { error: "Couldn't split the batch. Nothing was saved. Please try again." };
  }

  if (result.ok || result.isStale) refresh();
  return result;
}

/**
 * Undoes a split by voiding its "split" event. The original batch counts again and the new
 * ones stop counting. Refused once anything else was logged on one of the new batches.
 */
export async function undoSplit(batchId: string): Promise<VoidState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!batchId) return { error: "Pick a batch." };

  let result: VoidState;
  try {
    result = await db.transaction(async (tx): Promise<VoidState> => {
      // Lock the new batches too, so nothing can be logged on them while this is checked. All in
      // ID order like the other actions, so first find the split without a lock.
      const found = (await readActiveEvents(tx, batchId)).find((e) => e.type === "split");
      if (!found) return { error: "That batch isn't split." };
      const locked = await tx
        .select({ id: batches.id, label: batches.label })
        .from(batches)
        .where(or(eq(batches.id, batchId), eq(batches.splitEventId, found.id)))
        .orderBy(asc(batches.id))
        .for("update");

      // Read again after the locks, in case it was undone in the meantime.
      const batch = await lockBatch(tx, batchId, { allowSplit: true });
      if (batch.error !== undefined) return { error: batch.error };
      const split = batch.own.find((e) => e.id === found.id);
      if (!split) return { error: "This split was changed just now, maybe on another device. Nothing was undone. Please try again." };

      for (const { id, label } of locked.filter((b) => b.id !== batchId)) {
        // Every new batch has its first move, and a harvest if it was cut with the split (T153).
        // Anything more was logged after the split.
        const own = await readActiveEvents(tx, id);
        if (own.some((e) => isHarvest(e.type))) {
          return {
            error: `"${label}" has a harvest logged, so the split can't be undone. Undo the harvest first, on that batch's page: "Fix a mistake", then "Didn't happen".`,
          };
        }
        if (own.length > 1) {
          return {
            error: `"${label}" has had something logged since the split. To undo the split, remove that first, on that batch's page with "Fix a mistake".`,
          };
        }
      }

      const partIds = locked.map((b) => b.id).filter((id) => id !== batchId);
      // A photo of a part would be on a batch that no longer counts (T31). savePhoto locks the batch too.
      const [photo] = await tx.select({ batchId: photos.batchId }).from(photos).where(and(inArray(photos.batchId, partIds), isNull(photos.removedAt))).limit(1);
      if (photo) {
        return {
          error: `"${locked.find((b) => b.id === photo.batchId)?.label}" has photos from since the split. To undo the split, remove those first, on that batch's page.`,
        };
      }

      // Clones cut from a part would point at a batch that no longer counts (T63).
      const clones = await clonesOf(tx, partIds, batch.phenoId);
      if (clones.length > 0) {
        return {
          error: `Clones were cut from one of the new batches: ${clones.map((c) => `"${c.label}"`).join(", ")}. To undo the split, first change Cut from on those, with Edit on each one's page.`,
        };
      }

      await insertVoids(tx, [{ ...split, reason: null }]);
      return { ok: true };
    });
  } catch (err) {
    console.error("undoSplit failed", err);
    return { error: "Couldn't undo the split. Please try again." };
  }

  if (result.ok) refresh();
  return result;
}

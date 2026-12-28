import { isHarvestRoom, type RoomType } from "../../db/room-types";
import { plantTotal } from "./batch-count";
import { batchStatus, changesStage, isPutAway, type Stage, type StatusEvent } from "./batch-status";
import { dayIn } from "./event-time";
import { moveSavedWithHarvest } from "./existing-steps";

// What Harvest several (T91) does with each ticked batch, and when a move into a drying room asks
// about a harvest (T79). Used in the browser and on the server.

type Standing = { stage?: Stage; plantCount: number };

export type HarvestCheck =
  | "harvest"
  /** Harvested or dried already, maybe on another phone. It never gets a second harvest here. */
  | "already harvested"
  /** It lost every plant, but stays in flower until it's archived. */
  | "no plants"
  /** Not in flower any more, e.g. archived or back in veg, so the page was out of date. */
  | "not in flower";

/** Whether a batch can be harvested along with others, from how it stands right now. */
export function harvestCheck({ stage, plantCount }: Standing): HarvestCheck {
  if (stage === "Drying" || isPutAway(stage)) return "already harvested";
  if (stage !== "Flower") return "not in flower";
  return plantCount === 0 ? "no plants" : "harvest";
}

/**
 * Whether a move into a drying room asks to log the harvest too (T79): the batch is still in flower
 * now, and was on the day of the move. `before` and `after` are its events around the move.
 */
export function asksForHarvest(
  now: Standing,
  startingPlantCount: number,
  before: StatusEvent[],
  after: StatusEvent[],
): boolean {
  return (
    harvestCheck(now) === "harvest" &&
    batchStatus(startingPlantCount, before).stage === "Flower" &&
    !after.some((e) => changesStage(e.type))
  );
}

/**
 * Whether a split asks to harvest a new batch (T153): it's going into a drying room while the plants
 * are in flower. A split can't be before the batch's latest event, so the stage now is the stage then.
 */
export function splitAsksForHarvest(stage: Stage | undefined, roomType: RoomType | undefined): boolean {
  return stage === "Flower" && isHarvestRoom(roomType);
}

/**
 * What to say about the harvest after a move's zone was fixed (T153). A zone fix corrects the past,
 * so it never logs or undoes a harvest itself.
 */
export type ZoneFixHarvest =
  /** The move now goes into a drying room, and the batch is still in flower. */
  | "notHarvested"
  /** It no longer does, but the harvest saved with it still counts. */
  | "harvestKept"
  /** The same, on the batch's only move, which can't be undone along with the harvest. */
  | "harvestKeptOnlyMove";

/**
 * Which of those it is, from the batch as it was before the fix. `logged` also has the events from
 * before a split, `own` only its own, both oldest first. Nothing can be logged on a split original,
 * so there's nothing to say about one.
 */
export function zoneFixHarvest<T extends StatusEvent & { occurredAt: Date }>(
  batch: { startingPlantCount: number; logged: T[]; own: T[] },
  move: T,
  from: RoomType | undefined,
  to: RoomType | undefined,
): ZoneFixHarvest | undefined {
  const { startingPlantCount, logged, own } = batch;
  if (from === to || own.some((e) => e.type === "split")) return undefined;
  if (isHarvestRoom(to)) {
    const index = logged.indexOf(move);
    const asks = asksForHarvest(
      batchStatus(startingPlantCount, logged),
      startingPlantCount,
      logged.slice(0, index),
      logged.slice(index + 1),
    );
    return asks ? "notHarvested" : undefined;
  }
  if (!isHarvestRoom(from) || !own.some((e) => moveSavedWithHarvest(own, e) === move)) return undefined;
  return own.filter((e) => e.type === "moved").length === 1 ? "harvestKeptOnlyMove" : "harvestKept";
}

/** The question a move into a drying room asks. `moving` is every batch that would move. */
export type HarvestQuestion = {
  /** Which batches it's about and the day. Sent back with the answer, so a different one asks again. */
  key: string;
  /** The day of the move, YYYY-MM-DD. */
  day: string;
  /** Into a freezer, so it's logged as fresh frozen (T127). */
  isFreezer: boolean;
  batches: number;
  plants: number;
  /** Every batch that would move, also those not in flower, and the plants left in them. */
  moving: number;
  movingPlants: number;
};

/** The question's key, the same for the same batches in any order. */
export function harvestKey(day: string, batchIds: string[]): string {
  return [day, ...batchIds.toSorted()].join(" ");
}

/** Which batches a question is about, from its key, the same for the page's and the server's. */
export function askedBatchIds(question: Pick<HarvestQuestion, "key">): string[] {
  return question.key.split(" ").slice(1);
}

/**
 * What Move needs to ask about the harvest before Save (T210): the batch is in flower now with
 * plants left, and when its current flower stage started. Undefined if it can't be harvested.
 */
export type Harvestable = {
  plants: number;
  flowerStartedAt?: Date;
  /** That date is only a guess (T198). */
  isFlowerStartEstimated?: boolean;
};

export function harvestableNow(
  batch: Standing & { stageStartedAt?: Date; isStageStartEstimated?: boolean },
): Harvestable | undefined {
  if (harvestCheck(batch) !== "harvest") return undefined;
  return {
    plants: batch.plantCount,
    flowerStartedAt: batch.stageStartedAt,
    isFlowerStartEstimated: batch.isStageStartEstimated,
  };
}

/** Whether the picked day is before the day the batch's flower stage started, on the device's calendar. */
function isBeforeFlower({ flowerStartedAt }: Harvestable, day: string, timeZone: string): boolean {
  // With no start date the server's rule still asks, so this does too.
  return flowerStartedAt !== undefined && day < dayIn(timeZone, flowerStartedAt);
}

/**
 * The question Move shows as soon as a drying zone is picked (T210), worked out in the browser
 * since the day follows the device. The same rule as asksForHarvest: in flower now, and on the
 * picked day, so not before the day its flower stage started. The server still checks, and asks
 * or refuses if the page was out of date. Same key as the server's, so the answer counts there.
 */
export function pageHarvestQuestion(
  batchId: string,
  harvestable: Harvestable | undefined,
  roomType: RoomType | undefined,
  day: string,
  timeZone: string,
): HarvestQuestion | undefined {
  if (!harvestable || !isHarvestRoom(roomType) || !day) return undefined;
  if (isBeforeFlower(harvestable, day, timeZone)) return undefined;
  const { plants } = harvestable;
  return { key: harvestKey(day, [batchId]), day, isFreezer: roomType === "freezer", batches: 1, plants, moving: 1, movingPlants: plants };
}

type MovingBatch = Standing & {
  id: string;
  zoneId?: string;
  stageStartedAt?: Date;
  isStageStartEstimated?: boolean;
};

/**
 * What Move several shows before Save, from the ticked batches that are listed: the harvest
 * question (T214), the same rule as Move's, and the batches whose harvest can't be logged because
 * their flower date is a guess and later than the move (T198). A batch in the picked zone now is
 * left out, since the server skips it. For a backdated move that can differ from where it was that
 * day; then the server asks again on Save.
 */
export function pageHarvestSeveral<T extends MovingBatch>(
  ticked: T[],
  zoneId: string,
  roomType: RoomType | undefined,
  day: string,
  timeZone: string,
): { question?: HarvestQuestion; guessedLater: T[] } {
  if (!isHarvestRoom(roomType) || !day) return { guessedLater: [] };
  const moving = ticked.filter((b) => b.zoneId !== zoneId);
  const inFlower = moving.filter((b) => {
    const harvestable = harvestableNow(b);
    return harvestable !== undefined && !isBeforeFlower(harvestable, day, timeZone);
  });
  const guessedLater = moving.filter((b) =>
    guessedFlowerLater(harvestableNow(b), roomType, day, timeZone),
  );
  if (inFlower.length === 0) return { guessedLater };
  return {
    question: {
      key: harvestKey(day, inFlower.map((b) => b.id)),
      day,
      isFreezer: roomType === "freezer",
      batches: inFlower.length,
      plants: plantTotal(inFlower),
      moving: moving.length,
      movingPlants: plantTotal(moving),
    },
    guessedLater,
  };
}

/**
 * The guessed flower date that keeps a move into a drying room from asking about the harvest
 * (T198): by that guess, the batch wasn't in flower yet on the day of the move. Undefined if the
 * date is exact, or doesn't stand in the way.
 */
export function guessedFlowerLater(
  harvestable: Harvestable | undefined,
  roomType: RoomType | undefined,
  day: string,
  timeZone: string,
): Date | undefined {
  if (!harvestable?.isFlowerStartEstimated || !isHarvestRoom(roomType) || !day) return undefined;
  return isBeforeFlower(harvestable, day, timeZone) ? harvestable.flowerStartedAt : undefined;
}

/**
 * Why "Harvest and move" is refused when the server has nothing to ask (T210): the page asked by
 * itself, but the batches can't be harvested on that day any more, e.g. harvested on another phone.
 * Saving only the move would quietly drop the harvest the grower asked for.
 */
export function unaskedHarvestError(
  harvestToo: unknown,
  form: "move" | "moveSeveral",
): string | undefined {
  if (harvestToo !== "yes") return undefined;
  // Both can still show the page's own question, or their Move button if the page is up to date.
  return form === "move"
    ? "This batch can't be harvested on that day any more, e.g. it was harvested on another phone, so nothing was saved. Pick another date, or tap Only move it."
    : "None of the ticked batches can be harvested on that day any more, e.g. they were harvested on another phone, so nothing was saved. Pick another date, or move them without the harvest.";
}

/** Why a batch can't be harvested on the picked day: its flower stage only started after it. */
export function beforeFlowerError(startedOn: string, isEstimated: boolean): string {
  return isEstimated
    ? `it started flowering later than that, on ${startedOn}, but that date is only a guess. Fix it first with "Fix a mistake" on the batch, or pick another date.`
    : `it only started flowering on ${startedOn}. Pick a later date, or untick it.`;
}

type StrainRef = { strainId: string; strainName: string; breeder: string };

/** The strains of the batches listed, by name, to tick or untick all of one. */
export function strainsOf<T extends StrainRef & { id: string }>(
  batches: T[],
): { id: string; name: string; batchIds: string[] }[] {
  const byId = new Map<string, T[]>();
  for (const b of batches) byId.set(b.strainId, [...(byId.get(b.strainId) ?? []), b]);
  const groups = [...byId.values()];
  return groups
    .map((group) => {
      const { strainId, strainName, breeder } = group[0];
      const isShared = groups.some(
        ([o]) => o.strainId !== strainId && o.strainName.toLowerCase() === strainName.toLowerCase(),
      );
      return {
        id: strainId,
        name: isShared ? `${strainName} (${breeder})` : strainName,
        batchIds: group.map((b) => b.id),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" }));
}

/**
 * Whether to say that today is best for a wet weight: not for a harvest dated before today, which has
 * been losing water since. Days are YYYY-MM-DD on the grower's device, and `today` is empty until the
 * browser knows it (`useToday`), which counts as today.
 */
export function isWetWeightDay(day: string, today: string): boolean {
  return !(day < today);
}

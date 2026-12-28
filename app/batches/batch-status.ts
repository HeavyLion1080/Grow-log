import type { EventType } from "@/db/event-types";
import { isAfterHarvest } from "./dry";

export type Stage = "Seedling" | "Clone" | "Veg" | "Flower" | "Drying" | "Dried" | "Frozen" | "Archived";

/** Out of the grow and put away, so not drying any more either (T127). */
export const isPutAway = (stage: Stage | undefined) => stage === "Dried" || stage === "Frozen";

// Events that put a batch in a new stage. The rest (rooted, moved, loss, note) don't.
const STAGE_AFTER: Partial<Record<EventType, Stage>> = {
  sown: "Seedling",
  cloned: "Clone",
  to_veg: "Veg",
  flipped: "Flower",
  flowering: "Flower",
  harvested: "Drying",
  frozen: "Frozen",
  dry_done: "Dried",
  archived: "Archived",
};

/** The stage this event puts a batch in, or undefined if it doesn't change the stage. */
export function stageAfter(type: EventType): Stage | undefined {
  return STAGE_AFTER[type];
}

/**
 * The stage after this event for a batch in `current`. Freezing part of a harvest never takes the rest
 * off the drying rack (T127).
 */
export function nextStage(current: Stage | undefined, type: EventType): Stage | undefined {
  if (type === "frozen" && (current === "Drying" || current === "Dried")) return current;
  return stageAfter(type) ?? current;
}

/** True if this event puts a batch in a new stage. */
export function changesStage(type: EventType): boolean {
  return stageAfter(type) !== undefined;
}

/** Cut, to dry or for the freezer (T127). */
export const isHarvest = (type: string): type is "harvested" | "frozen" => type === "harvested" || type === "frozen";

/** True if this event started the batch. Every batch has one, or carries it on from a split. */
export function isStart(type: EventType): type is "sown" | "cloned" {
  return type === "sown" || type === "cloned";
}

/**
 * What an event that was only seen or done on a day is called in messages, e.g. "The height can't be
 * before …": a note, a herm (T124), a task of a schedule (T18), a height (T25), first pistils (T25b)
 * or a sprout date (T50), a rating (T26), a problem (T116), a training or its follow-up (T27).
 */
const OBSERVATIONS: Partial<Record<EventType, string>> = {
  note: "note",
  herm: "herm",
  task: "task",
  height: "height",
  first_pistils: "first pistils",
  sprouted: "sprout date",
  rating: "rating",
  problem: "problem",
  training: "training",
  follow_up: "follow-up",
  sample_weight: "sample weight",
  trimmed: "trimmed weight",
  cured: "cured weight",
  smoke_review: "smoke review",
  mother_start: "day it became a mother",
  watered: "watering",
  jar: "jar entry",
  washed: "wash",
  pressed: "press",
  pollinated: "pollination",
  reversed: "reversal",
  pollen_collected: "pollen",
};

/**
 * True for an event that never changes the stage, zone or plant count. So it can be logged and fixed
 * on an archived batch, and fixed on a split original.
 */
export function isObservation(type: EventType): boolean {
  return type in OBSERVATIONS;
}

/** What to call an event in a message, e.g. "sprout date", or "event" for a stage event, move or loss. */
export function observationName(type: EventType): string {
  return OBSERVATIONS[type] ?? "event";
}

type VoidableEvent = { id: string; type: EventType; voidsEventId: string | null };

/**
 * Drops events marked as mistakes, the voids that mark them, and the records of what was edited on
 * the batch itself. What's left is what happened in the grow. Keeps the order.
 */
export function activeEvents<T extends VoidableEvent>(events: T[]): T[] {
  const voidedIds = new Set(events.map((e) => e.voidsEventId));
  return events.filter(
    (e) => e.type !== "voided" && e.type !== "edited" && !voidedIds.has(e.id),
  );
}

/**
 * The part of an original batch's history that carries on into the batches it was split into.
 * `active` is every event on the original that still counts. Losses stay behind, because the
 * new batches' starting counts already leave those plants out.
 */
export function carriedOver<T extends { type: EventType }>(active: T[]): T[] {
  return active.filter((e) => e.type !== "loss" && e.type !== "split");
}

// What can still be fixed on a batch after it was split. Moves and losses can't be voided or
// re-dated, since that would change where the plants were or how many there were to split. A
// move's zone is the exception (T51, zoneFixBlocker), and any event's notes (T163).
// Observations always can.
const FIXABLE_AFTER_SPLIT: EventType[] = [
  "rooted",
  "to_veg",
  "flipped",
  "flowering",
  "harvested",
  "frozen",
  "dry_done",
];

/**
 * Why an event can't be voided, or undefined if it can.
 * `active` is every event on its batch that still counts.
 */
export function voidBlocker(type: EventType, active: { type: EventType }[]): string | undefined {
  if (isStart(type)) return "A batch's first event can't be voided, but its date can be fixed.";
  if (type === "split") return "Use Undo split instead.";
  if (active.some((e) => e.type === "split") && !FIXABLE_AFTER_SPLIT.includes(type) && !isObservation(type)) {
    return "This can't be voided after a split. Only stage events and notes can.";
  }
  if (type === "moved" && active.filter((e) => e.type === "moved").length <= 1) {
    return "This is the batch's only move, so it has to stay. If the zone is wrong, pick Wrong zone.";
  }
  return undefined;
}

/** Why a training or problem that was answered can't be undone: the answer would be about nothing. */
export function followedError(kind: "training" | "problem", needsNoResponse = false): string {
  if (needsNoResponse) return "It's marked \"no response needed\". Undo that first, it's right after it on the timeline.";
  return kind === "training"
    ? "It has a response, here or on a batch split from this one. Undo that first."
    : "It was marked as dealt with, here or on a batch split from this one. Undo that first.";
}

/**
 * Why an event on an archived batch can't be fixed this way, or undefined if it can (T158, T162).
 * Its notes can be fixed any way, since cure notes come in after the batch is archived, and a
 * harvest or dry done can get another weight (`fix` "weight"), e.g. a forgotten tare, since a
 * weight never changes the stage, zone or plant count. Any event's notes can be fixed (`fix`
 * "text", T163), since that changes nothing else: the page only offers its notes, harvests and dry
 * dones, but the server would take another event's too, which is harmless. Anything else waits
 * until it's unarchived, like logging (T60).
 */
export function archivedFixBlocker(
  type: EventType,
  stage: Stage | undefined,
  fix?: "weight" | "text",
): string | undefined {
  if (stage !== "Archived" || isObservation(type) || fix === "text") return undefined;
  if (isHarvest(type) || type === "dry_done") {
    return fix === "weight"
      ? undefined
      : "This batch is archived, so only its weight, notes and how dry was judged can be fixed. Unarchive it first, with the Unarchive button on its page, to change anything else.";
  }
  return "This batch is archived, so only its notes, weights and what was noticed or measured can be fixed. Unarchive it first, with the Unarchive button on its page.";
}

/** What "Fix a mistake" lists on an archived batch: its observations, harvests, dry dones and the archive itself, for its notes (T158, T162, T171). */
export function archivedFixChoices<T extends { type: EventType }>(choices: T[]): T[] {
  return choices.filter((e) => isObservation(e.type) || ["harvested", "frozen", "dry_done", "archived"].includes(e.type));
}

/** Why an event can't get a new date, or undefined if it can. Same as voiding, except for the start. */
export function dateFixBlocker(
  type: EventType,
  active: { type: EventType }[],
): string | undefined {
  return isStart(type) ? undefined : voidBlocker(type, active);
}

/**
 * False once the batch has a harvest or dry done that still counts. Its weights belong to it alone,
 * so they never carry over into new batches. `active` includes the history from before a split.
 */
export function canBeSplit(active: { type: EventType }[]): boolean {
  return !active.some((e) => isHarvest(e.type) || e.type === "dry_done" || isAfterHarvest(e.type));
}

/**
 * Why an event can't get another zone, or undefined if it can. A batch's only move can, and so can
 * a move on a split original (T51): each new batch logged its own move at the split, so where they
 * are now never changes, only the history they carry over from it.
 */
export function zoneFixBlocker(type: EventType): string | undefined {
  return type === "moved" ? undefined : "Only moves have a zone.";
}

export type StatusEvent = { type: EventType; zoneId: string | null; lossCount: number | null };

export type BatchStatus = {
  stage?: Stage;
  /** A milestone within the clone stage, so it's only true until the batch moves on. */
  isRooted: boolean;
  zoneId?: string;
  plantCount: number;
};

/**
 * Works out where a batch stands from its events, which must already be sorted by
 * occurredAt, then createdAt (oldest first), with voided ones dropped by activeEvents.
 * For a batch made by a split, start with the original's events from carriedOver.
 */
export function batchStatus(startingPlantCount: number, events: StatusEvent[]): BatchStatus {
  let stage: Stage | undefined;
  let hasRooted = false;
  let zoneId: string | undefined;
  let lost = 0;

  for (const event of events) {
    stage = nextStage(stage, event.type);
    if (event.type === "rooted") hasRooted = true;
    if (event.type === "moved") zoneId = event.zoneId ?? zoneId;
    if (event.type === "loss") lost += event.lossCount ?? 0;
  }

  return {
    stage,
    isRooted: hasRooted && stage === "Clone",
    zoneId,
    // Never below 0, even if the logged losses add up to more than the batch started with.
    plantCount: Math.max(0, startingPlantCount - lost),
  };
}

export type ListedBatch = { isSplitUndone: boolean; splitInto?: unknown; stage?: Stage };

/**
 * Still growing or drying, so events can be logged on it, it can move and it can be split. Not a
 * split original, an archived batch, or a batch from an undone split. The list and the batch page
 * both go by this.
 */
export function isCurrent(b: ListedBatch): boolean {
  return !b.isSplitUndone && !b.splitInto && b.stage !== "Archived";
}

/** Archived, so it can only be unarchived, edited or looked at. */
export function isArchivedBatch(b: ListedBatch): boolean {
  return !b.isSplitUndone && !b.splitInto && b.stage === "Archived";
}

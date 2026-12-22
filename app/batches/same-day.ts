import type { EventType } from "@/db/event-types";
import { changesStage } from "./batch-status";
import { dayIn } from "./event-time";
import { goesAlong } from "./seed-pop";

// Shared by the form (browser) and the server action. No server-only imports.

/** Stage events that can get another date (T57) or be undone (T101) on several batches at once. Not the archive. */
const SHARED_STEPS = [
  "rooted",
  "to_veg",
  "flipped",
  "flowering",
  "harvested",
  "dry_done",
] as const satisfies readonly EventType[];
export type SharedStep = (typeof SHARED_STEPS)[number];

export function isSharedStep(type: unknown): type is SharedStep {
  return SHARED_STEPS.some((step) => step === type);
}

/**
 * One stage event on one batch, for the "other batches" list. A batch's own are in the order they
 * happened (occurredAt, then createdAt), which hasLaterStage relies on: never re-sort them by stage.
 */
export type StageEventOption = {
  eventId: string;
  batchId: string;
  type: SharedStep;
  occurredAt: Date;
  isEstimated: boolean;
  /** Strain and pheno, e.g. "Gelato #4". */
  name: string;
  label: string;
  /** Harvests and dry dones only, if weighed. */
  weightGrams: number | null;
  /** Where the batch is now, to group the list by zone. */
  zoneId?: string;
  /** Split originals only: how many batches it was split into. They follow its new date. */
  splitInto?: number;
  /** Archived batches have no Fix a mistake button, so they're only counted. */
  isArchived: boolean;
  /** Harvests only: the move saved with it, which can go along (T154). */
  harvestMoveId?: string;
  /** That move is the batch's only one, so it can't be undone with the harvest. */
  isHarvestMoveOnly?: boolean;
};

type Picked = Pick<StageEventOption, "eventId" | "batchId" | "type" | "occurredAt" | "isEstimated">;

/**
 * The other batches' events of the same type on the same day as the picked one, in the device's
 * time zone. `goesAlong` follows the seed pop rule (T40): if the picked date is a guess, an exact
 * date stays as it is. Archived batches are only counted. The picked batch is left out, also a
 * second event of its own on that day.
 */
export function sameDayEvents(all: StageEventOption[], picked: Picked, timeZone: string) {
  const day = dayIn(timeZone, picked.occurredAt);
  const matches = all.filter(
    (e) =>
      e.batchId !== picked.batchId &&
      e.type === picked.type &&
      dayIn(timeZone, e.occurredAt) === day,
  );
  const listed = matches.filter((e) => !e.isArchived);
  return {
    goesAlong: listed.filter((e) => goesAlong(picked, e, timeZone)),
    /** Exact dates of their own, while the picked one is a guess. */
    staying: listed.filter((e) => !goesAlong(picked, e, timeZone)),
    archived: matches.length - listed.length,
  };
}

/**
 * The other batches' events of the same type on the same day as the picked one, to undo along with
 * it (T101). Whether a date is a guess doesn't matter here. Left out and only counted: archived
 * batches, split originals (the batches split from them would change too), and batches with a later
 * stage, which undoing this one wouldn't bring back to the stage before. Undefined if the picked
 * batch is a split original or has a later stage itself, so it can only be undone by itself.
 */
export function sameDayToUndo(all: StageEventOption[], picked: Picked, timeZone: string) {
  const byBatch = new Map<string, StageEventOption[]>();
  for (const e of all) byBatch.set(e.batchId, [...(byBatch.get(e.batchId) ?? []), e]);
  const own = (e: { batchId: string }) => byBatch.get(e.batchId) ?? [];
  const isSplit = (e: { batchId: string }) => own(e).some((o) => o.splitInto);
  const pickedOne = own(picked).find((e) => e.eventId === picked.eventId);
  if (!pickedOne || isSplit(pickedOne) || hasLaterStage(own(pickedOne), pickedOne)) return undefined;

  const day = dayIn(timeZone, picked.occurredAt);
  const matches = all.filter(
    (e) =>
      e.batchId !== picked.batchId &&
      e.type === picked.type &&
      dayIn(timeZone, e.occurredAt) === day,
  );
  const kept = matches.filter((e) => !e.isArchived);
  const whole = kept.filter((e) => !isSplit(e));
  const listed = whole.filter((e) => !hasLaterStage(own(e), e));
  return {
    listed,
    archived: matches.length - kept.length,
    split: kept.length - whole.length,
    movedOn: whole.length - listed.length,
  };
}

/**
 * Whether a batch got another stage after this event, so undoing it doesn't bring back the stage
 * before. Rooted never changes the stage, so it doesn't matter there. `own` is the batch's events,
 * in order, with this one in it.
 */
export function hasLaterStage<T extends { type: EventType }>(own: T[], event: T): boolean {
  return (
    changesStage(event.type) &&
    own.slice(own.indexOf(event) + 1).some((e) => changesStage(e.type))
  );
}

/**
 * One warning for several batches: each different warning once, after the batches it's about,
 * sorted so the same batches always give the same text (it's sent back to save anyway).
 */
export function groupedWarning(warnings: { name: string; warning: string }[]): string | undefined {
  if (warnings.length === 0) return undefined;
  const byText = new Map<string, string[]>();
  for (const { name, warning } of warnings) byText.set(warning, [...(byText.get(warning) ?? []), name]);
  return [...byText]
    .map(([warning, names]) => {
      const sorted = names.toSorted((a, b) => a.localeCompare(b));
      const shown = sorted.slice(0, 5).join(", ");
      const more = sorted.length > 5 ? ` and ${sorted.length - 5} more` : "";
      return `${shown}${more}: ${warning}`;
    })
    .toSorted((a, b) => a.localeCompare(b))
    .join(" ");
}

/**
 * One move on one batch, for fixing the zone of several batches at once (T41b). Only a batch's own
 * moves: the ones carried over from before a split belong to the original, and are fixed there.
 */
export type MoveOption = {
  eventId: string;
  batchId: string;
  occurredAt: Date;
  isEstimated: boolean;
  /** Where this move went. */
  zoneId: string;
  name: string;
  label: string;
  /** Where the batch is now, to group the list by zone. */
  currentZoneId?: string;
  /** It moved again after this, so its current zone won't change. */
  hasLaterMove: boolean;
  /** Split originals only: how many batches it was split into. Its plants are in those (T51). */
  splitInto?: number;
  isArchived: boolean;
};

type PickedMove = Pick<MoveOption, "eventId" | "batchId" | "occurredAt" | "zoneId">;

/**
 * The other batches' moves into the same zone on the same day as the picked one, in the device's
 * time zone (T41b). Nothing links moves saved together, but a pop's first moves and one Move
 * several usually have the same time, so those are `together` and start ticked; other moves into
 * that zone that day are listed too, unticked. Archived batches are only counted. Split originals
 * are listed since T51.
 * The picked batch is left out, also another move of its own that day.
 */
export function sameDayMoves(all: MoveOption[], picked: PickedMove, timeZone: string) {
  const day = dayIn(timeZone, picked.occurredAt);
  const matches = all.filter(
    (e) =>
      e.batchId !== picked.batchId &&
      e.zoneId === picked.zoneId &&
      dayIn(timeZone, e.occurredAt) === day,
  );
  const kept = matches.filter((e) => !e.isArchived);
  // One move per batch, since only one can change at once: the one at the picked time, else the latest.
  const isPickedTime = (e: MoveOption) => e.occurredAt.getTime() === picked.occurredAt.getTime();
  const perBatch = new Map<string, MoveOption>();
  for (const e of kept) {
    const other = perBatch.get(e.batchId);
    if (!other || (!isPickedTime(other) && (isPickedTime(e) || e.occurredAt >= other.occurredAt))) {
      perBatch.set(e.batchId, e);
    }
  }
  const listed = [...perBatch.values()];
  return {
    listed,
    together: listed.filter((e) => e.occurredAt.getTime() === picked.occurredAt.getTime()),
    archived: matches.length - kept.length,
  };
}

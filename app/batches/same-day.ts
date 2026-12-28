import type { EventType } from "@/db/event-types";
import { changesStage, isHarvest } from "./batch-status";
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
  "frozen",
  "dry_done",
  // Not a stage event, but a pop's are logged together (T50), so they can be fixed together too.
  "sprouted",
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
  /** Archived batches are only counted, except for their notes, which can be fixed there too. */
  isArchived: boolean;
  /** What the batch is now, e.g. "Drying", since the event can be weeks ago (T200). */
  stage?: string;
  /** Harvests only: the move saved with it, which can go along (T154). */
  harvestMoveId?: string;
  /** That move is the batch's only one, so it can't be undone with the harvest. */
  isHarvestMoveOnly?: boolean;
  /** That move's zone was fixed, so undoing it along isn't ticked by itself (T198). */
  isHarvestMoveZoneFixed?: boolean;
};

type Picked = Pick<StageEventOption, "eventId" | "batchId" | "type" | "occurredAt" | "isEstimated">;

/** How far a harvest or dry done looks for the same event on other days (T85). */
export const NEARBY_DAYS = 2;

/**
 * A room is chopped or bucked over 1 to 3 days, so a harvest or dry done also lists other batches'
 * on nearby days (T85). A flip happens on one day, so the rest only list the same day.
 */
export function takesNearby(type: EventType): boolean {
  return isHarvest(type) || type === "dry_done";
}

/** Whole days between two moments in the device's calendar, so a clock change never counts. */
export function daysApart(timeZone: string, a: Date, b: Date): number {
  const day = (d: Date) => Date.parse(`${dayIn(timeZone, d)}T00:00:00Z`);
  return Math.round(Math.abs(day(a) - day(b)) / 86_400_000);
}

type Dated = Pick<Picked, "occurredAt" | "isEstimated">;

/**
 * True if another batch's event gets the picked one's new date. On the same day, the seed pop rule
 * (T40, `goesAlong`). On a nearby day (T85), a guess always can and an exact date only if the
 * picked one is exact too, so a guess never overwrites an exact date; nearby ones start unticked.
 */
export function goesAlongNearby(picked: Dated, other: Dated, timeZone: string): boolean {
  if (daysApart(timeZone, picked.occurredAt, other.occurredAt) === 0) {
    return goesAlong(picked, other, timeZone);
  }
  return other.isEstimated || !picked.isEstimated;
}

/**
 * The other batches' events of the same type on the same day as the picked one, in the device's
 * time zone. `goesAlong` follows the seed pop rule (T40): if the picked date is a guess, an exact
 * date stays as it is. Archived batches are only counted. The picked batch is left out, also a
 * second event of its own on that day. A harvest or dry done also has `nearby`: other batches'
 * within NEARBY_DAYS days, one per batch, the closest (T85), with the same guess rule.
 */
export function sameDayEvents(all: StageEventOption[], picked: Picked, timeZone: string) {
  const others = all.filter((e) => e.batchId !== picked.batchId && e.type === picked.type);
  const apart = (e: StageEventOption) => daysApart(timeZone, picked.occurredAt, e.occurredAt);
  const matches = others.filter((e) => apart(e) === 0);
  const listed = matches.filter((e) => !e.isArchived);
  const sameDayBatches = new Set(listed.map((e) => e.batchId));
  const closest = new Map<string, StageEventOption>();
  if (takesNearby(picked.type)) {
    for (const e of others) {
      const days = apart(e);
      if (days === 0 || days > NEARBY_DAYS || e.isArchived || sameDayBatches.has(e.batchId)) continue;
      const other = closest.get(e.batchId);
      if (!other || days < apart(other)) closest.set(e.batchId, e);
    }
  }
  const near = [...closest.values()];
  return {
    goesAlong: listed.filter((e) => goesAlong(picked, e, timeZone)),
    /** Exact dates of their own, while the picked one is a guess. */
    staying: listed.filter((e) => !goesAlong(picked, e, timeZone)),
    archived: matches.length - listed.length,
    nearby: near.filter((e) => goesAlongNearby(picked, e, timeZone)),
    nearbyStaying: near.filter((e) => !goesAlongNearby(picked, e, timeZone)).length,
  };
}

/**
 * The other batches' events of the same type on the same day as the picked one, to add the same
 * follow-up to their notes (T179). The date doesn't change, so a guess or a split original doesn't
 * matter. One per batch, the latest, since only one can change at once. Archived batches too (T200).
 */
export function sameDayToAdd(all: StageEventOption[], picked: Picked, timeZone: string) {
  const day = dayIn(timeZone, picked.occurredAt);
  const latest = new Map<string, StageEventOption>();
  for (const e of all) {
    if (e.batchId === picked.batchId || e.type !== picked.type) continue;
    if (dayIn(timeZone, e.occurredAt) !== day) continue;
    // A batch's own are in the order they happened.
    latest.set(e.batchId, e);
  }
  return { listed: [...latest.values()] };
}

/**
 * True if an event's notes can be fixed on several batches at once (T200, T271): any but a split's or an
 * archive's, which the app reads back or other batches follow.
 */
export const takesSharedNotes = (type: EventType) => type !== "split" && type !== "archived";

/** One event with notes on one batch, for fixing the same text on several (T200). */
export type NoteOption = Omit<StageEventOption, "type"> & { type: EventType; notes: string; tagIds?: string[] };

/**
 * The other batches' events of the same type on the same day as the picked one that `matches` finds
 * the same text or line on (T200). One per batch, the latest.
 */
export function sameDayNotes(
  all: NoteOption[],
  picked: Pick<NoteOption, "batchId" | "occurredAt"> & { type: string },
  timeZone: string,
  matches: (e: NoteOption) => boolean,
): NoteOption[] {
  const day = dayIn(timeZone, picked.occurredAt);
  const latest = new Map<string, NoteOption>();
  for (const e of all) {
    if (e.batchId === picked.batchId || e.type !== picked.type || dayIn(timeZone, e.occurredAt) !== day) continue;
    if (matches(e)) latest.set(e.batchId, e);
  }
  return [...latest.values()];
}

/**
 * Only the notes with a line that another batch's event of that type has too, within a day, so a page
 * isn't sent every note.
 */
export function withSharedLines(all: NoteOption[]): NoteOption[] {
  const byLine = new Map<string, NoteOption[]>();
  const keys = (e: NoteOption) => [...new Set(e.notes.split(/\r?\n/).map((l) => l.trimEnd()))].filter(Boolean).map((l) => `${e.type} ${l}`);
  for (const e of all) for (const key of keys(e)) {
    const same = byLine.get(key);
    if (same) same.push(e);
    else byLine.set(key, [e]);
  }
  const DAY = 24 * 60 * 60 * 1000;
  return all.filter((e) =>
    keys(e).some((key) => byLine.get(key)!.some((o) => o.batchId !== e.batchId && Math.abs(o.occurredAt.getTime() - e.occurredAt.getTime()) < DAY)),
  );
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
  /** Its zone was fixed already. */
  isZoneFixed?: boolean;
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
 * The picked batch is left out, also another move of its own that day. With `wrongZones`, moves into
 * any of those are listed: a whole table that was wrong (T173).
 */
export function sameDayMoves(
  all: MoveOption[],
  picked: PickedMove,
  timeZone: string,
  wrongZones: ReadonlySet<string> = new Set([picked.zoneId]),
) {
  const day = dayIn(timeZone, picked.occurredAt);
  const matches = all.filter(
    (e) =>
      e.batchId !== picked.batchId &&
      wrongZones.has(e.zoneId) &&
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

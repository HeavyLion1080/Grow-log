import { extractTitle } from "./extracts";
import type { EventType } from "@/db/event-types";
import type { WeighedAs } from "@/db/weighed-as";
import { isAppReason } from "./app-reasons";
import { sameTags, tagNames } from "../notes/tag-checks";
import { notesAdded, splitNotes } from "./existing-steps";
import { jarTitle } from "./jars";
import { dryTitle, isDryWeight, judgedText } from "./dry";
import { sameReview } from "./smoke";
import type { SmokeScores } from "@/db/smoke-review";
import { eventTitle } from "./follow-ups";
import type { Aspect, PlantPart } from "@/db/see-and-do";
import type { WateringInfo } from "./watering";

type LoggedEvent = {
  id: string;
  type: EventType;
  zoneId: string | null;
  lossCount: number | null;
  weightGrams: number | null;
  weighedAs: WeighedAs | null;
  /** Trimmed weights (T81) and dry dones (T89) only. */
  trimGrams?: number | null;
  larfGrams?: number | null;
  outGrams?: number | null;
  meterReading?: number | null;
  /** Heights only (T25). */
  heightCm?: number | null;
  /** Tasks only (T18). */
  taskName?: string | null;
  taskSkipped?: boolean | null;
  /** Ratings, problems, trainings and follow-ups (T116, T26, T27). */
  aspect?: Aspect | null;
  detail?: string | null;
  score?: number | null;
  /** Trichomes only (T306). */
  cloudyPercent?: number | null;
  plantPart?: PlantPart | null;
  followsEventId?: string | null;
  /** Smoke reviews only (T29). */
  review?: SmokeScores | null;
  reviewer?: string | null;
  /** Waterings only (T117). */
  watering?: WateringInfo;
  breeding?: { text: string };
  /** Notes only (T61). */
  tagIds?: string[];
  voidsEventId: string | null;
  replacesEventId: string | null;
  occurredAt: Date;
  isEstimated: boolean;
  notes: string | null;
};

type BatchLink = { id: string; label: string };
export type SplitPartLink = BatchLink & { startingPlantCount: number };

export type TimelineBatch = BatchLink & {
  /** Every event logged on this batch, also voided ones and voids. Oldest first. */
  logged: LoggedEvent[];
  splitFrom?: BatchLink;
  splitInto?: SplitPartLink[];
};

/**
 * What was fixed about a voided event: its date, its zone, its weight, its height, its choice or number, its text, its tags, what kind of event it is (a
 * flip became "Started flowering" or the other way round), or that it never happened.
 */
export type FixKind = "date" | "zone" | "weight" | "height" | "details" | "text" | "tags" | "type" | "mistake";

/** The event logged in place of a fixed one: what the fix changed it to. */
export type Replacement = {
  type: EventType;
  occurredAt: Date;
  isEstimated: boolean;
  zoneName?: string;
  weightGrams: number | null;
  weighedAs: WeighedAs | null;
  heightCm?: number | null;
  title?: string;
  judged?: string;
  /** Notes only: the names of its tags. */
  tags?: string[];
};

export type TimelineItem = {
  id: string;
  type: EventType;
  occurredAt: Date;
  isEstimated: boolean;
  zoneName?: string;
  lossCount: number | null;
  /** Harvests and dry dones only, if weighed. */
  weightGrams: number | null;
  /** Weighed harvests only. */
  weighedAs: WeighedAs | null;
  /** Heights only (T25). */
  heightCm?: number | null;
  /** What a rating, problem, training or follow-up says, e.g. "Vigor 7 of 10". */
  title?: string;
  /** Dry dones only (T89): how it was judged. */
  judged?: string;
  /** Ticked tasks that are a training only (T27): what was done. */
  training?: string;
  notes: string | null;
  /** Tasks only (T18): its name when it was ticked, and whether it was skipped. */
  task?: { name: string; isSkipped: boolean };
  /** Notes only, if it has any (T61). By name. */
  tags?: { id: string; name: string }[];
  /** Set if it was logged on another batch, before this one was split off. */
  loggedOn?: BatchLink;
  /** Set if it was voided, also when it was logged again with another date, zone or type. */
  voided?: {
    fix: FixKind;
    reason: string | null;
    /** The app changed it by itself, along with a fix or change of the grower's (T54). */
    isAppChange: boolean;
    /**
     * When it was fixed (T53): the void's time, which `insertVoids` sets to the moment it was saved.
     * Who fixed it shows once there are several users (T34).
     */
    at: Date;
    replacement?: Replacement;
    /** A notes fix that only added text under them (T172, "Add to notes"). */
    isAddedTo?: true;
  };
  /** The batches a split made, if it was this batch that was split. */
  splitInto?: SplitPartLink[];
  /** An event that counts, whose notes were fixed at some point (T164, T163). */
  isEdited?: true;
};

/**
 * What was fixed about a voided event. `replacement` is the event logged in its place, if any.
 * Fixes from before T44 have no link to it, so those count as a mistake.
 */
function fixKind(event: LoggedEvent, replacement: LoggedEvent | undefined): FixKind {
  if (!replacement) return "mistake";
  if (event.type !== replacement.type) return "type";
  // Only moves have a zone. Some events from before T41 have one too, which a date fix drops.
  if (event.type === "moved" && event.zoneId !== replacement.zoneId) return "zone";
  // Before the text: logging another height the same day can fix the first and add to its notes.
  if ((event.heightCm ?? null) !== (replacement.heightCm ?? null)) return "height";
  if (
    (event.detail ?? null) !== (replacement.detail ?? null) ||
    (event.score ?? null) !== (replacement.score ?? null) ||
    (event.cloudyPercent ?? null) !== (replacement.cloudyPercent ?? null) ||
    (event.plantPart ?? null) !== (replacement.plantPart ?? null) ||
    // What a watering was (T283): its own row, so only a changed one has another ID.
    event.watering?.id !== replacement.watering?.id ||
    !sameReview(event, replacement) ||
    // How dry was judged (T89), or a weight after the harvest (T88, T81).
    judgedText(event) !== judgedText(replacement) ||
    jarTitle(event) !== jarTitle(replacement) ||
    extractTitle(event) !== extractTitle(replacement) ||
    (isDryWeight(event.type) && dryTitle(event) !== dryTitle(replacement))
  ) {
    return "details";
  }
  // A text fix keeps the date (T58), and a date fix keeps the grower's text, though not always
  // the line on how the date was guessed, so only the grower's own text is compared, on any event
  // (T163). Only when the time stayed too, so an old date fix that dropped some text isn't one.
  if (
    event.occurredAt.getTime() === replacement.occurredAt.getTime() &&
    splitNotes(event).own !== splitNotes(replacement).own
  ) {
    return "text";
  }
  // A tag fix keeps the date and text, and any other fix keeps the tags. Only when the time stayed
  // too, since code from before T61 drops them on a date fix.
  if (
    event.occurredAt.getTime() === replacement.occurredAt.getTime() &&
    !sameTags(event.tagIds, replacement.tagIds)
  ) {
    return "tags";
  }
  // A weight fix keeps the date, and a date fix keeps the weight (fixWeight, replaceInBatches).
  const isReweighed =
    event.weightGrams !== replacement.weightGrams || event.weighedAs !== replacement.weighedAs;
  return isReweighed ? "weight" : "date";
}

/**
 * True if the event's notes were fixed at some point (T164, any event since T163): one of the
 * fixes it went through, back along its links, was a text fix. One only given another date, or
 * whose guessed date was confirmed, wasn't. `byId` is every event logged on its batch.
 */
function wasTextFixed(note: LoggedEvent, byId: Map<string, LoggedEvent>): boolean {
  return wasFixed("text", note, byId);
}

/**
 * True if a move's zone was fixed at some point, also if its date was fixed since (T198). Undoing
 * it along with its harvest would drop the right zone, so the form doesn't start with that ticked.
 */
export function wasZoneFixed(move: LoggedEvent, byId: Map<string, LoggedEvent>): boolean {
  return wasFixed("zone", move, byId);
}

/** True if one of the fixes an event went through, back along its links, was of this kind. */
function wasFixed(kind: FixKind, event: LoggedEvent, byId: Map<string, LoggedEvent>): boolean {
  // Each event replaces at most one, on the same batch, so this ends. The count guards a bad row.
  let newer = event;
  for (let steps = 0; newer.replacesEventId && steps < byId.size; steps++) {
    const older = byId.get(newer.replacesEventId);
    if (!older) return false;
    if (fixKind(older, newer) === kind) return true;
    newer = older;
  }
  return false;
}

/** Waterings and jar openings, which come daily and mostly say the same. Never one with notes, or a jar being filled or emptied. */
const foldKind = (item: TimelineItem): "watered" | "jar" | undefined =>
  item.voided || item.notes || (item.type !== "watered" && item.type !== "jar") || (item.type === "jar" && /, (filled|emptied)(,|$)/.test(item.title ?? "")) ? undefined : item.type;

/** From this many in a row they're one line that folds open (T284, T325). */
const MIN_FOLDED = 3;

/** The timeline's entries, with each run of waterings or jar openings in one. `isApart` is true if something shows right before an entry, e.g. a photo. */
export function foldRuns(items: TimelineItem[], isApart: (item: TimelineItem, newer: TimelineItem | undefined) => boolean): TimelineItem[][] {
  const rows: TimelineItem[][] = [];
  items.forEach((item, i) => {
    const kind = foldKind(item);
    if (kind && i > 0 && foldKind(items[i - 1]) === kind && !isApart(item, items[i - 1])) rows.at(-1)!.push(item);
    else rows.push([item]);
  });
  return rows.flatMap((row) => (row.length >= MIN_FOLDED ? [row] : row.map((item) => [item])));
}

/**
 * Every event on a batch's timeline, newest first. A batch made by a split starts with the events
 * of the batch it came from that still count, without losses: those plants were never part of it.
 * `lossesOn` are the batches that do have some. Voided events are only there for the batch itself.
 */
export function timelineOf(
  batch: TimelineBatch,
  batchById: (id: string) => TimelineBatch | undefined,
  zoneName: (zoneId: string) => string | undefined,
  /** Every tag's name, hidden ones too. */
  tagNameById: ReadonlyMap<string, string> = new Map(),
): { items: TimelineItem[]; lossesOn: BatchLink[] } {
  // The first batch, the one split off from it, and so on up to this one.
  const line: TimelineBatch[] = [batch];
  for (let first = batch; first.splitFrom; first = line[0]) {
    const original = batchById(first.splitFrom.id);
    if (!original) break;
    line.unshift(original);
  }

  // What a follow-up answers, as it was last fixed: it can be from before a split.
  const everyEvent = new Map(line.flatMap((b) => b.logged).map((e) => [e.id, e]));
  const newer = new Map([...everyEvent.values()].flatMap((e) => (e.replacesEventId ? [[e.replacesEventId, e]] : [])));
  const titleOf = (event: LoggedEvent) => {
    let target = event.followsEventId ? everyEvent.get(event.followsEventId) : undefined;
    for (let next = target && newer.get(target.id); next; next = newer.get(next.id)) target = next;
    return eventTitle(event, target);
  };

  const items: TimelineItem[] = [];
  const lossesOn: BatchLink[] = [];
  for (const source of line) {
    const { id, label, logged, splitInto } = source;
    const isOwn = source === batch;
    const voids = new Map(logged.map((e) => [e.voidsEventId, e]));
    const replacements = new Map(logged.map((e) => [e.replacesEventId, e]));
    const byId = new Map(logged.map((e) => [e.id, e]));
    for (const event of logged) {
      const voidedBy = voids.get(event.id);
      // A void shows on the event it voids.
      if (event.type === "voided" || (voidedBy && !isOwn)) continue;
      // What was edited on the original was about that batch, not this one.
      if (event.type === "edited" && !isOwn) continue;
      if (event.type === "loss" && !isOwn) {
        if (!lossesOn.some((other) => other.id === id)) lossesOn.push({ id, label });
        continue;
      }
      const replacement = replacements.get(event.id);
      items.push({
        id: event.id,
        type: event.type,
        occurredAt: event.occurredAt,
        isEstimated: event.isEstimated,
        // Only on moves. A batch's first move already says where it started.
        zoneName: event.type === "moved" && event.zoneId ? zoneName(event.zoneId) : undefined,
        lossCount: event.lossCount,
        weightGrams: event.weightGrams,
        weighedAs: event.weighedAs,
        heightCm: event.heightCm,
        title: titleOf(event),
        judged: judgedText(event),
        training: event.type === "task" ? (event.detail ?? undefined) : undefined,
        notes: event.notes,
        task: event.taskName ? { name: event.taskName, isSkipped: event.taskSkipped === true } : undefined,
        tags: event.tagIds?.length
          ? event.tagIds
              .flatMap((id) => {
                const name = tagNameById.get(id);
                return name === undefined ? [] : [{ id, name }];
              })
              .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }))
          : undefined,
        loggedOn: isOwn ? undefined : { id, label },
        voided: voidedBy && {
          fix: fixKind(event, replacement),
          reason: voidedBy.notes,
          isAppChange: isAppReason(voidedBy.notes),
          at: voidedBy.occurredAt,
          isAddedTo:
            replacement && fixKind(event, replacement) === "text" && notesAdded(event, replacement)
              ? true
              : undefined,
          replacement: replacement && {
            type: replacement.type,
            occurredAt: replacement.occurredAt,
            isEstimated: replacement.isEstimated,
            zoneName:
              replacement.type === "moved" && replacement.zoneId
                ? zoneName(replacement.zoneId)
                : undefined,
            weightGrams: replacement.weightGrams,
            weighedAs: replacement.weighedAs,
            heightCm: replacement.heightCm,
            title: titleOf(replacement) ?? replacement.detail ?? undefined,
            judged: judgedText(replacement),
            tags: tagNames(replacement.tagIds ?? [], tagNameById),
          },
        },
        splitInto: event.type === "split" && isOwn && !voidedBy ? splitInto : undefined,
        isEdited: !voidedBy && wasTextFixed(event, byId) ? true : undefined,
      });
    }
  }
  return { items: items.reverse(), lossesOn };
}

/**
 * How many of the timeline's fixes the grower made (T54). Changes the app made along with one,
 * e.g. a first move that went along with its start, show but aren't counted.
 */
export function fixCount(items: Pick<TimelineItem, "voided">[]): number {
  return items.filter((i) => i.voided && !i.voided.isAppChange).length;
}

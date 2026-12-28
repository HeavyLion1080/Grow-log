import type { EventType } from "@/db/event-types";
import type { Origin } from "@/db/origins";
import { isHarvest, changesStage } from "./batch-status";
import { dayIn, pickedTime } from "./event-time";

// Shared by the forms (browser) and the server actions. No server-only imports.

/** The stages a batch can be in when it's added after it has already started growing. */
export const CURRENT_STAGES = ["Seedling", "Clone", "Veg", "Flower", "Drying"] as const;
export type CurrentStage = (typeof CURRENT_STAGES)[number];

export function isCurrentStage(value: unknown): value is CurrentStage {
  return CURRENT_STAGES.some((stage) => stage === value);
}

/** How a batch in this stage started, or undefined if it could be either. */
export function originOfStage(stage: CurrentStage): Origin | undefined {
  if (stage === "Seedling") return "seed";
  if (stage === "Clone") return "clone";
  return undefined;
}

export const MAX_DAYS_AGO = 3650;
export const MAX_WEEKS_AGO = 520;

/** What the grower knows about when a step happened. */
export type StepDate =
  | { kind: "date"; day: string }
  | { kind: "ago"; days: number }
  | { kind: "weeks"; weeks: number }
  | { kind: "unknown" };

export const STEP_FIELDS = ["start", "rooted", "to_veg", "flower", "harvest", "zone"] as const;
export type StepField = (typeof STEP_FIELDS)[number];
export type StepDates = Record<StepField, StepDate>;

/** A typed number, or NaN for an empty box, which Number would turn into 0. */
export function readNumber(value: FormDataEntryValue | null): number {
  const text = String(value ?? "").trim();
  return text === "" ? NaN : Number(text);
}

/** Reads what one StepDateField in existing-fields.tsx sends. A missing one counts as unknown. */
export function readStepDate(formData: FormData, field: string): StepDate {
  const kind = formData.get(`${field}Kind`);
  if (kind === "date") return { kind, day: String(formData.get(`${field}Date`) ?? "") };
  if (kind === "ago") {
    return { kind, days: readNumber(formData.get(`${field}Ago`)) };
  }
  if (kind === "weeks") return { kind, weeks: readNumber(formData.get(`${field}Weeks`)) };
  return { kind: "unknown" };
}

/** Reads the dates of every step that ExistingFields asks for. */
export function readStepDates(formData: FormData): StepDates {
  return {
    start: readStepDate(formData, "start"),
    rooted: readStepDate(formData, "rooted"),
    to_veg: readStepDate(formData, "to_veg"),
    flower: readStepDate(formData, "flower"),
    harvest: readStepDate(formData, "harvest"),
    zone: readStepDate(formData, "zone"),
  };
}

export type KnownDate = {
  day: string;
  pickedAt: Date;
  /** How the date was guessed, for the event's notes. Null if it's exact. */
  guess: string | null;
  error?: undefined;
};

/** Works out the day from an exact date or a number of days or weeks ago, or returns an error message. */
export function knownDate(
  date: Exclude<StepDate, { kind: "unknown" }>,
  timeZone: string,
): KnownDate | { error: string } {
  let day: string;
  let guess: string | null = null;
  if (date.kind !== "date") {
    // Any valid day will do: this only checks the time zone, which dayIn would throw on.
    const { error } = pickedTime("2000-01-01", timeZone);
    if (error !== undefined) return { error };
    const [amount, unit, most] =
      date.kind === "weeks"
        ? ([date.weeks, "week", MAX_WEEKS_AGO] as const)
        : ([date.days, "day", MAX_DAYS_AGO] as const);
    if (!Number.isInteger(amount) || amount < 0 || amount > most) {
      const name = unit === "week" ? "Weeks" : "Days";
      return { error: `${name} ago must be a whole number from 0 to ${most}.` };
    }
    const days = unit === "week" ? amount * 7 : amount;
    const today = dayIn(timeZone, new Date());
    day = new Date(Date.parse(today) - days * 86_400_000).toISOString().slice(0, 10);
    guess = `Estimated as ${amount} ${unit}${amount === 1 ? "" : "s"} before ${today}.`;
  } else {
    day = date.day;
  }
  const { occurredAt, error } = pickedTime(day, timeZone);
  if (error !== undefined) return { error };
  return { day, pickedAt: occurredAt, guess };
}

export type ExistingEvent = {
  type: EventType;
  occurredAt: Date;
  /** The date is a guess. */
  isEstimated: boolean;
  notes: string | null;
};

const UNKNOWN_START = "Start date unknown.";
const UNKNOWN_MOVE = "Move date unknown.";
const MOVE_WITH_START = "Move date goes with the start.";
const START_MOVED_BACK = "Guess moved back to fit an earlier event.";
const FIXED_GUESSES = [UNKNOWN_START, UNKNOWN_MOVE, MOVE_WITH_START, START_MOVED_BACK];
const AGO_GUESS = /^Estimated as \d+ (?:day|week)s? before \d{4}-\d{2}-\d{2}\.$/;

type DatedEvent = { type: EventType; occurredAt: Date; isEstimated: boolean; notes: string | null };
type Noted = Pick<DatedEvent, "isEstimated" | "notes">;

/**
 * Splits an event's notes into the grower's own and how its date was guessed. The guess is always
 * the last line, and only on an estimated event.
 */
export function splitNotes({ isEstimated, notes }: Noted): { own: string | null; guess?: string } {
  if (!isEstimated || notes === null) return { own: notes };
  const lineBreak = notes.lastIndexOf("\n");
  const guess = notes.slice(lineBreak + 1);
  if (!FIXED_GUESSES.includes(guess) && !AGO_GUESS.test(guess)) return { own: notes };
  return { own: lineBreak === -1 ? null : notes.slice(0, lineBreak), guess };
}

/**
 * An event's notes with new text from the grower (T58, T163). Keeps the line on how its date was
 * guessed, if it was, under the new text. Empty text leaves only that line, or no notes at all.
 */
export function withOwnText(event: Noted, text: string): string | null {
  const { guess } = splitNotes(event);
  if (!text) return guess ?? null;
  return guess ? `${text}\n${guess}` : text;
}

/**
 * An event's notes with a follow-up added under the grower's own text (T172), e.g. how the plants
 * took a feed a few days later. The line on how its date was guessed stays last.
 */
export function withAddedText(event: Noted, added: string): string | null {
  const { own } = splitNotes(event);
  return withOwnText(event, own ? `${own}\n${added}` : added);
}

/**
 * True if `after`'s own text is `before`'s with more added under it (T172), so a fix only added to
 * the notes. Not when there was no text before: that's the first text, not an addition.
 */
export function notesAdded(before: Noted, after: Noted): boolean {
  // Notes saved before T172 may have Windows line breaks.
  const old = splitNotes(before).own?.replaceAll("\r\n", "\n");
  const now = splitNotes(after).own?.replaceAll("\r\n", "\n");
  return !!old && !!now && now.length > old.length + 1 && now.startsWith(`${old}\n`);
}

/**
 * True if a follow-up is only the date the "Add" box starts with, e.g. "Dec 24:", so nothing was
 * typed (T172).
 */
export function isOnlyDayPrefix(text: string): boolean {
  return /^[A-Z][a-z]{2} \d{1,2}:?$/.test(text.trim());
}

/** True if the grower didn't know when the batch started, so its date only stands in for one. */
export function isStartUnknown(start: Noted): boolean {
  return splitNotes(start).guess === UNKNOWN_START;
}

/**
 * The event with its date guessed as `guess` says, or exact if that's null. Keeps the grower's
 * own notes and drops how the date was guessed before.
 */
export function withGuess<T extends Noted>(event: T, guess: string | null): T {
  const { own } = splitNotes(event);
  return {
    ...event,
    isEstimated: guess !== null,
    notes: guess !== null && own !== null ? `${own}\n${guess}` : (guess ?? own),
  };
}

/**
 * True if a batch's first move gets the same new date when its start is fixed. `next` is the
 * event right after the start. A normal batch logs the two together. On a batch added while it
 * was already growing, only a move with no date of its own goes along.
 */
export function moveFollowsStart(
  start: DatedEvent,
  next: DatedEvent | undefined,
  timeZone: string,
): boolean {
  if (next?.type !== "moved") return false;
  if (dayIn(timeZone, next.occurredAt) !== dayIn(timeZone, start.occurredAt)) return false;
  if (!next.isEstimated) return !start.isEstimated;
  const { guess } = splitNotes(next);
  return guess === UNKNOWN_MOVE || guess === MOVE_WITH_START;
}

/**
 * The first move, going along with a start that got a new date. Its date is as good as the
 * start's, unless it was never known to begin with.
 */
export function moveWithStart<T extends DatedEvent>(move: T, isStartGuess: boolean): T {
  if (splitNotes(move).guess === UNKNOWN_MOVE) return move;
  return withGuess(move, isStartGuess ? MOVE_WITH_START : null);
}

/**
 * A guessed start, moved to just before an event that turned out to be earlier. It's still a
 * guess, so it stays estimated. `next` is the event right after the start: a first move that only
 * has the start's date comes back too, right after it.
 */
export function startMovedBack<T extends DatedEvent>(
  start: T,
  next: T | undefined,
  before: Date,
  timeZone: string,
): T[] {
  const occurredAt = new Date(before.getTime() - STEP_GAP_MS);
  const isUnknown = splitNotes(start).guess === UNKNOWN_START;
  const moved = {
    ...withGuess(start, isUnknown ? UNKNOWN_START : START_MOVED_BACK),
    occurredAt,
  };
  const takesMove =
    next && moveFollowsStart(start, next, timeZone) && splitNotes(next).guess === MOVE_WITH_START;
  return takesMove ? [moved, { ...next, occurredAt }] : [moved];
}

/**
 * The move that goes with a harvest (T154): the batch's next event, a move at the exact same time.
 * "Harvest and move" (T79) saves them that way, but so can a harvest and a move logged separately
 * for the same past day, since a backdated event takes the time of the batch's latest event that
 * day (`pickedTime`). Either way they happened together, so the grower is asked, never assumed.
 * `own` is the batch's events that still count, oldest first.
 */
export function moveSavedWithHarvest<T extends { type: string; occurredAt: Date }>(
  own: T[],
  harvest: T,
): T | undefined {
  if (!isHarvest(harvest.type)) return undefined;
  const next = own[own.indexOf(harvest) + 1];
  return next?.type === "moved" && next.occurredAt.getTime() === harvest.occurredAt.getTime()
    ? next
    : undefined;
}

/** The other way round (T174): the harvest a move was saved with, by the same rule. */
export function harvestSavedWithMove<T extends { type: string; occurredAt: Date }>(
  own: T[],
  move: T,
): T | undefined {
  return own.find((e) => isHarvest(e.type) && moveSavedWithHarvest(own, e) === move);
}

/**
 * The move that takes a stage event's new date along with it, and why (T154): a move with no date
 * saved on that stage always does (`moveSavedOnStage`), and a harvest's move only if the grower
 * left it ticked (`withHarvestMove`).
 */
export function moveAlong<T extends DatedEvent>(
  own: T[],
  stageEvent: T,
  timeZone: string,
  withHarvestMove: boolean,
): { move: T; isHarvestMove: boolean } | undefined {
  const onStage = moveSavedOnStage(own, stageEvent, timeZone);
  if (onStage) return { move: onStage, isHarvestMove: false };
  const withHarvest = withHarvestMove ? moveSavedWithHarvest(own, stageEvent) : undefined;
  return withHarvest && { move: withHarvest, isHarvestMove: true };
}

/**
 * The move with no known date that was saved on this stage event's day, if there is one. It goes
 * along when the stage event gets a new date. `own` is every event on the batch that still
 * counts, oldest first.
 */
export function moveSavedOnStage<T extends DatedEvent>(
  own: T[],
  stageEvent: T,
  timeZone: string,
): T | undefined {
  const index = own.findIndex((e) => e.type === "moved" && splitNotes(e).guess === UNKNOWN_MOVE);
  if (index === -1) return undefined;
  // Rooted doesn't count: the move was saved on the day the current stage started.
  if (own.slice(0, index).findLast((e) => changesStage(e.type)) !== stageEvent) return undefined;
  const isSameDay =
    dayIn(timeZone, own[index].occurredAt) === dayIn(timeZone, stageEvent.occurredAt);
  return isSameDay ? own[index] : undefined;
}

/**
 * True if a move can be saved again at a new time without passing another move, which could
 * change the batch's zone. Saved again, it sorts after anything else at that exact time.
 */
export function keepsMoveOrder<T extends DatedEvent>(own: T[], move: T, newTime: Date): boolean {
  const index = own.indexOf(move);
  return own.every(
    (e, i) =>
      e.type !== "moved" ||
      i === index ||
      (i < index ? e.occurredAt <= newTime : e.occurredAt > newTime),
  );
}

type PlacedMove = { id: string; type: string; zoneId: string | null; occurredAt: Date };

/**
 * What a move's new date does to the order of the batch's moves (T199), or undefined if it was in
 * the same zones in the same order. `logged` is every event as it is now, with the move, and `before`
 * and `after` the others around its new time, with a guessed start's first move already moved back,
 * so that one doesn't count as passed. All oldest first.
 */
export function moveOrderChange<T extends PlacedMove>(
  logged: T[],
  move: T,
  before: T[],
  after: T[],
): { passed: T[]; oldLatest: T; newLatest: T } | undefined {
  const isMove = (e: T) => e.type === "moved";
  const old = logged.filter(isMove);
  const wasBefore = new Set(old.slice(0, old.indexOf(move)).map((e) => e.id));
  const nowBefore = before.filter(isMove);
  const nowAfter = after.filter(isMove);
  const now = [...nowBefore, move, ...nowAfter];
  if (old.every((e, i) => e.zoneId === now[i].zoneId)) return undefined;
  return {
    passed: [
      ...nowBefore.filter((e) => !wasBefore.has(e.id)),
      ...nowAfter.filter((e) => wasBefore.has(e.id)),
    ],
    oldLatest: old[old.length - 1],
    newLatest: now[now.length - 1],
  };
}

/**
 * The question before saving that (T199). It starts with where the batch would be now, if that
 * changes. `newDay` is the picked day, so another day always asks again. `isDried` is whether it was harvested, since a dry's conditions follow its rooms.
 */
export function moveOrderWarning<T extends PlacedMove>(
  { passed, oldLatest, newLatest }: { passed: T[]; oldLatest: T; newLatest: T },
  move: T,
  zoneName: (move: T) => string,
  dayName: (move: T) => string,
  newDay: string,
  isDried: boolean,
): string {
  const to = (e: T) => `the one to ${zoneName(e)} on ${dayName(e)}`;
  const dry = isDried ? " Its dry's room conditions can change too." : "";
  if (oldLatest.zoneId !== newLatest.zoneId) {
    const why =
      newLatest.id === move.id
        ? `this move would come after ${to(oldLatest)}`
        : `its latest move would be ${to(newLatest)}`;
    return `With this move on ${newDay}, the batch would now be in ${zoneName(newLatest)}, not ${zoneName(oldLatest)}, since ${why}.${dry}`;
  }
  const others = passed.length === 1 ? to(passed[0]) : `${passed.length} other moves`;
  return `On ${newDay}, this move would pass ${others}, so where the batch was on past days would change.${dry}`;
}

type PlacedStep = Omit<ExistingEvent, "occurredAt"> & { day: string };

// Far enough apart that "Wrong date", which goes 1 ms before the next step, always fits in between.
const STEP_GAP_MS = 1000;

/**
 * The events for a batch that's already growing, oldest first, or an error message.
 * Steps with an unknown date are left out, so their day counts stay empty instead of wrong.
 * The start and the move can't be left out, so those get the closest day that's known.
 */
export function existingEvents({
  stage,
  origin,
  isAutoflower,
  dates,
  timeZone,
}: {
  stage: CurrentStage;
  origin: Origin;
  /** Flower starts with "flowering" instead of "flipped". */
  isAutoflower: boolean;
  dates: StepDates;
  timeZone: string;
}): { events: ExistingEvent[]; error?: undefined } | { events?: undefined; error: string } {
  const steps: { field: StepField; type: EventType; name: string }[] = [
    origin === "seed"
      ? { field: "start", type: "sown", name: "sown" }
      : { field: "start", type: "cloned", name: "cloned" },
  ];
  if (origin === "clone") steps.push({ field: "rooted", type: "rooted", name: "rooted" });
  const isPastVeg = stage === "Flower" || stage === "Drying";
  if (stage === "Veg" || isPastVeg) {
    steps.push({ field: "to_veg", type: "to_veg", name: "veg" });
  }
  if (isPastVeg) {
    steps.push(
      isAutoflower
        ? { field: "flower", type: "flowering", name: "flowering" }
        : { field: "flower", type: "flipped", name: "flip" },
    );
  }
  // Hanging already when the grower started with the app (T233).
  if (stage === "Drying") steps.push({ field: "harvest", type: "harvested", name: "harvest" });

  const stageField: StepField =
    stage === "Drying" ? "harvest" : stage === "Flower" ? "flower" : stage === "Veg" ? "to_veg" : "start";
  const stageStep = steps.find((s) => s.field === stageField)!;
  if (dates[stageField].kind === "unknown") {
    return { error: `The ${stageStep.name} date is needed. A rough number of days or weeks ago is fine.` };
  }

  /** The step on its day, undefined if the day isn't known, or an error message. */
  const place = (type: EventType, date: StepDate, name: string): PlacedStep | undefined | string => {
    if (date.kind === "unknown") return undefined;
    const known = knownDate(date, timeZone);
    if (known.error !== undefined) return `The ${name} date: ${known.error}`;
    return { type, day: known.day, isEstimated: known.guess !== null, notes: known.guess };
  };

  const placed: PlacedStep[] = [];
  let previous: { day: string; name: string } | undefined;
  for (const { field, type, name } of steps) {
    const step = place(type, dates[field], name);
    if (typeof step === "string") return { error: step };
    if (!step) continue;
    if (previous && step.day < previous.day) {
      return { error: `The ${name} date can't be before the ${previous.name} date.` };
    }
    placed.push(step);
    previous = { day: step.day, name };
  }

  const move = place("moved", dates.zone, "zone") ?? {
    type: "moved" as const,
    day: placed.find((s) => s.type === stageStep.type)!.day,
    isEstimated: true,
    notes: UNKNOWN_MOVE,
  };
  if (typeof move === "string") return { error: move };

  if (dates.start.kind === "unknown") {
    const day = move.day < placed[0].day ? move.day : placed[0].day;
    placed.unshift({ type: steps[0].type, day, isEstimated: true, notes: UNKNOWN_START });
  } else if (move.day < placed[0].day) {
    return { error: `The zone date can't be before the ${steps[0].name} date.` };
  }

  // The move goes after every step on its day. The steps are already in grow order.
  const after = placed.findIndex((s) => s.day > move.day);
  placed.splice(after === -1 ? placed.length : after, 0, move);

  const events: ExistingEvent[] = [];
  for (const day of new Set(placed.map((s) => s.day))) {
    const sameDay = placed.filter((s) => s.day === day);
    const last = pickedTime(day, timeZone);
    if (last.error !== undefined) return { error: last.error };
    // Count back from the picked time, so nothing is in the future. Just after midnight that
    // would land on the day before, so count forward instead.
    const counted = new Date(last.occurredAt.getTime() - (sameDay.length - 1) * STEP_GAP_MS);
    const first = dayIn(timeZone, counted) === day ? counted : last.occurredAt;
    sameDay.forEach(({ type, isEstimated, notes }, i) =>
      events.push({
        type,
        occurredAt: new Date(first.getTime() + i * STEP_GAP_MS),
        isEstimated,
        notes,
      }),
    );
  }
  return { events };
}

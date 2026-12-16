import type { EventType } from "@/db/event-types";
import type { Origin } from "@/db/origins";
import { dayIn, pickedTime } from "./event-time";

// Shared by the forms (browser) and the server actions. No server-only imports.

/** The stages a batch can be in when it's added after it has already started growing. */
export const CURRENT_STAGES = ["Seedling", "Clone", "Veg", "Flower"] as const;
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

/** What the grower knows about when a step happened. */
export type StepDate =
  | { kind: "date"; day: string }
  | { kind: "ago"; days: number }
  | { kind: "unknown" };

export const STEP_FIELDS = ["start", "rooted", "to_veg", "flipped", "zone"] as const;
export type StepField = (typeof STEP_FIELDS)[number];
export type StepDates = Record<StepField, StepDate>;

/** Reads what StepDateField in existing-fields.tsx sends. A missing step counts as unknown. */
export function readStepDates(formData: FormData): StepDates {
  const read = (field: StepField): StepDate => {
    const kind = formData.get(`${field}Kind`);
    if (kind === "date") return { kind, day: String(formData.get(`${field}Date`) ?? "") };
    if (kind === "ago") {
      const days = String(formData.get(`${field}Ago`) ?? "").trim();
      // An empty box would otherwise turn into 0.
      return { kind, days: days === "" ? NaN : Number(days) };
    }
    return { kind: "unknown" };
  };
  return {
    start: read("start"),
    rooted: read("rooted"),
    to_veg: read("to_veg"),
    flipped: read("flipped"),
    zone: read("zone"),
  };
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

type DatedEvent = { type: EventType; occurredAt: Date; isEstimated: boolean; notes: string | null };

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
  return next.isEstimated ? next.notes === UNKNOWN_MOVE : !start.isEstimated;
}

/**
 * A guessed start, moved to just before an event that turned out to be earlier. It's still a
 * guess, so it stays estimated.
 */
export function startMovedBack<T extends DatedEvent>(start: T, before: Date): T {
  return {
    ...start,
    occurredAt: new Date(before.getTime() - STEP_GAP_MS),
    notes: start.notes === UNKNOWN_START ? UNKNOWN_START : "Guess moved back to fit an earlier event.",
  };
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
  dates,
  timeZone,
}: {
  stage: CurrentStage;
  origin: Origin;
  dates: StepDates;
  timeZone: string;
}): { events: ExistingEvent[]; error?: undefined } | { events?: undefined; error: string } {
  // Any valid day will do: this only checks the time zone, which dayIn would throw on.
  const { error: timeZoneError } = pickedTime("2000-01-01", timeZone);
  if (timeZoneError) return { error: timeZoneError };
  const today = dayIn(timeZone, new Date());

  const steps: { field: StepField; type: EventType; name: string }[] = [
    origin === "seed"
      ? { field: "start", type: "sown", name: "sown" }
      : { field: "start", type: "cloned", name: "cloned" },
  ];
  if (origin === "clone") steps.push({ field: "rooted", type: "rooted", name: "rooted" });
  if (stage === "Veg" || stage === "Flower") {
    steps.push({ field: "to_veg", type: "to_veg", name: "veg" });
  }
  if (stage === "Flower") steps.push({ field: "flipped", type: "flipped", name: "flip" });

  const stageField: StepField =
    stage === "Flower" ? "flipped" : stage === "Veg" ? "to_veg" : "start";
  const stageStep = steps.find((s) => s.field === stageField)!;
  if (dates[stageField].kind === "unknown") {
    return { error: `The ${stageStep.name} date is needed. A rough number of days ago is fine.` };
  }

  /** The step on its day, undefined if the day isn't known, or an error message. */
  const place = (type: EventType, date: StepDate, name: string): PlacedStep | undefined | string => {
    if (date.kind === "unknown") return undefined;
    if (date.kind === "ago") {
      if (!Number.isInteger(date.days) || date.days < 0 || date.days > MAX_DAYS_AGO) {
        return `Days ago for the ${name} date must be a whole number from 0 to ${MAX_DAYS_AGO}.`;
      }
      const day = new Date(Date.parse(today) - date.days * 86_400_000).toISOString().slice(0, 10);
      const ago = `${date.days} ${date.days === 1 ? "day" : "days"}`;
      return { type, day, isEstimated: true, notes: `Estimated as ${ago} before ${today}.` };
    }
    const { error } = pickedTime(date.day, timeZone);
    if (error) return `The ${name} date: ${error}`;
    return { type, day: date.day, isEstimated: false, notes: null };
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

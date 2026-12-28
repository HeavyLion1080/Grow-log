import { MAX_FLOWER_DAY, MAX_PROGRAM_NAME, MAX_STEP_DAYS, MAX_STEP_NAME, PROGRAM_KINDS, type ProgramKind } from "../../db/program-kinds";
import type { WateredAs, WaterUnit } from "../../db/watering";
import { canWater, gallonsToMix, readAmountFields } from "../batches/watering";
import type { Stage } from "../batches/batch-status";
import { dayIn } from "../batches/event-time";
import type { Recipe } from "../recipes/recipes";
import { daysBetween } from "../batches/day-counter";
import { addDays } from "../today/due-tasks";

// Feeding and IPM programs (T24): a rotation of steps, on a table. What's next is worked
// out from the last turn, never stored. Plain functions, safe for client components.

/** A recipe, or something typed like "Plain water", and how many days until the step after it. */
export type StepValues = {
  recipeId: string | null;
  name: string | null;
  days: number;
  /** Only on these days of flower (T289). 0 to 0 is before flower, and none is any time. */
  fromDay?: number | null;
  toDay?: number | null;
  /** How much, if it isn't the table's own amount (T290). */
  amount?: number | null;
  unit?: WaterUnit | null;
  measuredAs?: WateredAs | null;
};
export type Step = StepValues & { id: string; position: number };
export type Program = {
  id: string;
  name: string;
  kind: ProgramKind;
  isHidden: boolean;
  /** The ones it has now, in order. */
  steps: Step[];
};
/** The last turn that was ticked on a table: its step (which may have been taken out since), and the day it was really done. */
export type Turn = { turn: number; stepId: string; position: number; days: number; day: string };
export type Amount = { amount: number; unit: WaterUnit; measuredAs: WateredAs };

/** A step as it shows on a turn: its name, also if it's a recipe's. */
export type TurnStep = Step & { label: string; recipe?: Recipe };

/** A program on a table or a reservoir, as it's loaded. The browser works out the next turn (`withNext`), since that goes by its days. */
export type LoadedProgram = {
  id: string;
  programId: string;
  programName: string;
  kind: ProgramKind;
  tableId: string;
  tableName: string;
  roomId: string;
  roomName: string;
  /** It's on a reservoir (T286), whose ID and name are then the table's here: a turn is one fill. */
  isReservoir: boolean;
  /** The table's own, for steps that don't say. */
  ownAmount?: Amount;
  startsOn: string;
  steps: TurnStep[];
  last?: Turn & { id: string; checkedAt: Date; isSkipped: boolean; name: string; /** When what it logged was re-dated since (T300). */ movedTo?: Date[]; isAllMoved?: boolean };
  batches: { id: string; stage?: Stage; plantCount: number; stageStartedAt?: Date; isStageStartEstimated?: boolean; arrivedAt?: Date }[];
  /** The reservoir its table is on. */
  fedBy?: string;
};

/** The same, with its next turn. Nothing's due while nothing grows there. */
export type TableProgram = LoadedProgram & {
  /** How much the next turn is. */
  amount?: Amount;
  next: { turn: number; due: string; stepId: string; name: string; recipe?: Recipe };
  /** Every step is for other days of flower than it's in now, so there's nothing to do (T289). */
  isWaiting: boolean;
  /** Its day of flower, 0 before it. */
  flowerDay: number;
};

export const amountOfStep = ({ amount, unit, measuredAs }: StepValues): Amount | undefined => (amount && unit && measuredAs ? { amount, unit, measuredAs } : undefined);

/** The day a turn was really done: the latest day of what it logged, if that got another date since (T300). */
export function doneDay(day: string, movedTo: Date[] | undefined, isAllMoved: boolean | undefined, timeZone: string): string {
  const days = (movedTo ?? []).map((at) => dayIn(timeZone, at));
  return (isAllMoved ? days : [day, ...days]).toSorted().at(-1) ?? day;
}

/** Works out a program's next turn, on the grower's device. */
export function withNext(p: LoadedProgram, { today, timeZone }: { today: string; timeZone: string }): TableProgram {
  const last = p.last && { ...p.last, day: doneDay(p.last.day, p.last.movedTo, p.last.isAllMoved, timeZone) };
  // The batch that's furthest along. One in flower with no date is on day 1 at least.
  const flowering = p.batches.filter((b) => b.stage === "Flower");
  const since = flowering.map((b) => (b.stageStartedAt ? dayIn(timeZone, b.stageStartedAt) : today)).toSorted()[0];
  const flowerDayOn = (day: string) => (since ? Math.max(1, daysBetween(since, day > today ? day : today) + 1) : 0);
  // As it was on that day, also before today.
  const flowerDayThen = (day: string) => (since ? Math.max(0, daysBetween(since, day) + 1) : 0);
  const { turn, step, due: planned, fits } = nextTurn(p.steps, p.startsOn, last, flowerDayOn)!;
  const due = fits ? firstFit(p.steps, planned, today, flowerDayThen) : planned;
  // A tank is filled by the gallon, never by the plant.
  const stepAmount = amountOfStep(step);
  return { ...p, last, amount: stepAmount && !(p.isReservoir && stepAmount.measuredAs === "per_plant") ? stepAmount : p.ownAmount, next: { turn, due, stepId: step.id, name: step.label, recipe: step.recipe }, isWaiting: !fits, flowerDay: flowerDayOn(due) };
}

/**
 * The day it's really due: never before the plants came onto the table, so one that stood empty for a
 * while isn't weeks late. Undefined while nothing's growing there.
 */
export function dueOn({ next, batches, isWaiting }: Pick<TableProgram, "batches"> & { next: { due: string }; isWaiting?: boolean }, timeZone: string): string | undefined {
  if (batches.length === 0 || isWaiting) return undefined;
  const arrived = batches.map((b) => (b.arrivedAt ? dayIn(timeZone, b.arrivedAt) : next.due)).toSorted()[0];
  return arrived > next.due ? arrived : next.due;
}

export const MAX_STEPS = 20;

const fitsDay = (s: Step, day: number) => s.fromDay == null || s.toDay == null || (day >= s.fromDay && day <= s.toDay);
const lastDayOf = (steps: Step[]) => Math.max(0, ...steps.map((s) => s.toDay ?? 0));

/**
 * The day a turn could first be done: the day it was planned, or if no step was for that day of flower, the
 * first one after it that has a step. So a bloom chart put on in veg isn't weeks late on the day of the flip.
 */
function firstFit(steps: Step[], planned: string, today: string, flowerDayThen: (day: string) => number): string {
  const lastDay = lastDayOf(steps);
  const fits = (day: string) => steps.some((s) => fitsDay(s, lastDay > 0 ? Math.min(flowerDayThen(day), lastDay) : flowerDayThen(day)));
  let day = planned;
  while (day < today && !fits(day)) day = addDays(day, 1);
  return day;
}

/**
 * The next turn and the day it's due. It counts from the day the last one was done, so a late one
 * moves the rest: two sprays never land closer together than the program says. After the last step
 * it starts over. After an edit it goes on from the step that was done last, wherever that is now, so
 * the same spray never comes twice in a row by accident.
 * Steps for other days of flower are passed over (T289), so a week's step can come again until the week is
 * over. After the last week of the chart, its last one stays. `fits` is false if none is for that day:
 * then the step is only what would have been next.
 */
export function nextTurn<S extends Step>(steps: S[], startsOn: string, last?: Turn, flowerDayOn: (day: string) => number = () => 0): { turn: number; step: S; due: string; fits: boolean } | undefined {
  const next = inOrder(steps, startsOn, last);
  if (!next) return undefined;
  const lastDay = lastDayOf(steps);
  const day = lastDay > 0 ? Math.min(flowerDayOn(next.due), lastDay) : flowerDayOn(next.due);
  const from = steps.indexOf(next.step);
  const step = [...steps.slice(from), ...steps.slice(0, from)].find((s) => fitsDay(s, day));
  return { ...next, step: step ?? next.step, fits: step !== undefined };
}

/** The next step going round, whatever day of flower it is. */
function inOrder<S extends Step>(steps: S[], startsOn: string, last?: Turn): { turn: number; step: S; due: string } | undefined {
  if (steps.length === 0) return undefined;
  if (!last) return { turn: 1, step: steps[0], due: startsOn };
  const at = steps.findIndex((s) => s.id === last.stepId);
  // Taken out since: whatever moved into its place is next.
  const step = at >= 0 ? steps[at + 1] : steps.find((s) => s.position >= last.position);
  return { turn: last.turn + 1, step: step ?? steps[0], due: addDays(last.day, steps[at]?.days ?? last.days) };
}

/** Turns that are the same mix (T287): the same step, from the same recipe, with the same amount. In the order they came. */
export const sameMix = <D extends { p: Pick<TableProgram, "id" | "isReservoir" | "amount"> & { next: Pick<TableProgram["next"], "stepId"> } }>(dues: D[]): D[][] => [
  ...Map.groupBy(dues, ({ p }) => JSON.stringify([p.isReservoir ? p.id : p.next.stepId, p.amount && [p.amount.amount, p.amount.unit, p.amount.measuredAs]])).values(),
];

/** Late, today, or coming up: "3 days late" is 3. */
export const daysLate = (due: string, today: string) => Math.max(0, daysBetween(due, today));

/** Gallons to mix for the plants growing on the table now. */
export function mixFor(amount: Amount | undefined, batches: { stage?: Stage; plantCount: number }[]): number | undefined {
  if (!amount) return undefined;
  return gallonsToMix(amount, batches.filter(canWater).reduce((n, b) => n + b.plantCount, 0));
}

/** What the program form sends: a recipe or a name, and days, per step. Steps left empty are skipped. */
export function readProgram(
  { name, kind }: { name: string; kind: string },
  rows: { ids: string[]; recipeIds: string[]; names: string[]; days: string[]; whens?: string[]; fromDays?: string[]; toDays?: string[]; amounts?: string[]; units?: string[]; measuredAs?: string[] },
): { name: string; kind: ProgramKind; steps: (StepValues & { id: string | undefined })[]; error?: undefined } | { error: string } {
  const trimmed = name.trim();
  if (!trimmed) return { error: "Program name is required." };
  if (trimmed.length > MAX_PROGRAM_NAME) return { error: `The name can't be longer than ${MAX_PROGRAM_NAME} characters.` };
  const isKind = PROGRAM_KINDS.find((k) => k === kind);
  if (!isKind) return { error: "Pick Feeding or IPM." };
  const steps: (StepValues & { id: string | undefined })[] = [];
  for (const [i, recipeId] of rows.recipeIds.entries()) {
    const typed = rows.names[i]?.trim() ?? "";
    if (!recipeId && !typed) continue;
    const days = Number(rows.days[i]?.trim());
    if (typed.length > MAX_STEP_NAME) return { error: `Step ${i + 1} can't be longer than ${MAX_STEP_NAME} characters.` };
    if (!Number.isInteger(days) || days < 1 || days > MAX_STEP_DAYS) {
      return { error: `Step ${i + 1}: days until the next one is a whole number from 1 to ${MAX_STEP_DAYS}.` };
    }
    const range = readFlowerDays(rows.whens?.[i], rows.fromDays?.[i], rows.toDays?.[i]);
    if (range.error !== undefined) return { error: `Step ${i + 1}: ${range.error}` };
    const sent: Record<string, string | undefined> = { amount: rows.amounts?.[i], unit: rows.units?.[i], measuredAs: rows.measuredAs?.[i] };
    const { error: amountError, ...amount } = readAmountFields((n) => sent[n] ?? "") as { error?: string };
    if (amountError !== undefined) return { error: `Step ${i + 1}: ${amountError}` };
    const more = { ...range.value, ...(amount as Pick<StepValues, "amount" | "unit" | "measuredAs">) };
    // Its own ID if the program had it already, so an edit doesn't lose the place in the rotation.
    const id = rows.ids[i] || undefined;
    steps.push(recipeId ? { id, recipeId, name: null, days, ...more } : { id, recipeId: null, name: typed, days, ...more });
  }
  if (steps.length === 0) return { error: "Add at least one step." };
  if (steps.length > MAX_STEPS) return { error: `A program can have up to ${MAX_STEPS} steps.` };
  return { name: trimmed, kind: isKind, steps };
}

/** "week" with days of flower, "veg" for before flower, or any time. */
function readFlowerDays(when = "", from = "", to = ""): { value: { fromDay: number | null; toDay: number | null }; error?: undefined } | { error: string } {
  if (when === "veg") return { value: { fromDay: 0, toDay: 0 } };
  if (when !== "flower") return { value: { fromDay: null, toDay: null } };
  const [fromDay, toDay] = [Number(from.trim()), Number(to.trim())];
  if (![fromDay, toDay].every(Number.isInteger) || fromDay < 1 || toDay < fromDay || toDay > MAX_FLOWER_DAY) {
    return { error: `the days of flower go from 1 to ${MAX_FLOWER_DAY}, the first one before the last.` };
  }
  return { value: { fromDay, toDay } };
}

/** "Flower day 22 to 28", "Before flower", or nothing for any time. */
export function flowerDaysText({ fromDay, toDay }: Pick<StepValues, "fromDay" | "toDay">): string | undefined {
  if (fromDay == null || toDay == null) return undefined;
  if (toDay === 0) return "before flower";
  return fromDay === toDay ? `flower day ${fromDay}` : `flower day ${fromDay} to ${toDay}`;
}

/** To tell if an edit changes anything. */
export const stepValues = (steps: (StepValues & { id?: string })[]) => JSON.stringify(steps.map((s) => [s.id ?? null, s.recipeId, s.name, s.days, s.fromDay ?? null, s.toDay ?? null, s.amount ?? null, s.unit ?? null, s.measuredAs ?? null]));

/** The newest version of a recipe, since a program follows its edits (T23). */
export function newestRecipe<R extends { id: string; replacesRecipeId: string | null }>(all: R[], id: string): R | undefined {
  let newest = all.find((r) => r.id === id);
  for (let next = newest; next; next = all.find((r) => r.replacesRecipeId === next!.id)) newest = next;
  return newest;
}

/** When a batch came onto the table it's on now, from its moves (oldest first): moves between its own zones don't count. */
export function arrivedOn(moves: { zoneId?: string | null; occurredAt: Date }[], zoneIds: ReadonlySet<string>): Date | undefined {
  let since: Date | undefined;
  for (const m of moves.toReversed()) {
    if (!m.zoneId || !zoneIds.has(m.zoneId)) break;
    since = m.occurredAt;
  }
  return since;
}

export const daysText = (days: number) => (days === 1 ? "1 day" : `${days} days`);

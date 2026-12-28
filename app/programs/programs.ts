import { MAX_PROGRAM_NAME, MAX_STEP_DAYS, MAX_STEP_NAME, PROGRAM_KINDS, type ProgramKind } from "../../db/program-kinds";
import type { WateredAs, WaterUnit } from "../../db/watering";
import { canWater, gallonsToMix } from "../batches/watering";
import type { Stage } from "../batches/batch-status";
import { dayIn } from "../batches/event-time";
import type { Recipe } from "../recipes/recipes";
import { daysBetween } from "../batches/day-counter";
import { addDays } from "../today/due-tasks";

// Feeding and IPM programs (T24): a rotation of steps, on a table. What's next is worked
// out from the last turn, never stored. Plain functions, safe for client components.

/** A recipe, or something typed like "Plain water", and how many days until the step after it. */
export type StepValues = { recipeId: string | null; name: string | null; days: number };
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

/** A program on a table, with its next turn and what's growing there now. Nothing's due while that's empty. */
export type TableProgram = {
  id: string;
  programId: string;
  programName: string;
  kind: ProgramKind;
  tableId: string;
  tableName: string;
  roomId: string;
  roomName: string;
  amount?: Amount;
  next: { turn: number; due: string; stepId: string; name: string; recipe?: Recipe };
  last?: { id: string; day: string; checkedAt: Date; isSkipped: boolean; name: string };
  batches: { id: string; stage?: Stage; plantCount: number; stageStartedAt?: Date; isStageStartEstimated?: boolean; arrivedAt?: Date }[];
  /** The reservoir its table is on. */
  fedBy?: string;
};

/**
 * The day it's really due: never before the plants came onto the table, so one that stood empty for a
 * while isn't weeks late. Undefined while nothing's growing there.
 */
export function dueOn({ next, batches }: Pick<TableProgram, "batches"> & { next: { due: string } }, timeZone: string): string | undefined {
  if (batches.length === 0) return undefined;
  const arrived = batches.map((b) => (b.arrivedAt ? dayIn(timeZone, b.arrivedAt) : next.due)).toSorted()[0];
  return arrived > next.due ? arrived : next.due;
}

export const MAX_STEPS = 20;

/**
 * The next turn and the day it's due. It counts from the day the last one was done, so a late one
 * moves the rest: two sprays never land closer together than the program says. After the last step
 * it starts over. After an edit it goes on from the step that was done last, wherever that is now, so
 * the same spray never comes twice in a row by accident.
 */
export function nextTurn(steps: Step[], startsOn: string, last?: Turn): { turn: number; step: Step; due: string } | undefined {
  if (steps.length === 0) return undefined;
  if (!last) return { turn: 1, step: steps[0], due: startsOn };
  const at = steps.findIndex((s) => s.id === last.stepId);
  // Taken out since: whatever moved into its place is next.
  const step = at >= 0 ? steps[at + 1] : steps.find((s) => s.position >= last.position);
  return { turn: last.turn + 1, step: step ?? steps[0], due: addDays(last.day, steps[at]?.days ?? last.days) };
}

/** Turns that are the same mix (T287): the same step, from the same recipe, with the same amount. In the order they came. */
export const sameMix = <D extends { p: Pick<TableProgram, "amount"> & { next: Pick<TableProgram["next"], "stepId"> } }>(dues: D[]): D[][] => [
  ...Map.groupBy(dues, ({ p }) => JSON.stringify([p.next.stepId, p.amount && [p.amount.amount, p.amount.unit, p.amount.measuredAs]])).values(),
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
  rows: { ids: string[]; recipeIds: string[]; names: string[]; days: string[] },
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
    // Its own ID if the program had it already, so an edit doesn't lose the place in the rotation.
    const id = rows.ids[i] || undefined;
    steps.push(recipeId ? { id, recipeId, name: null, days } : { id, recipeId: null, name: typed, days });
  }
  if (steps.length === 0) return { error: "Add at least one step." };
  if (steps.length > MAX_STEPS) return { error: `A program can have up to ${MAX_STEPS} steps.` };
  return { name: trimmed, kind: isKind, steps };
}

/** To tell if an edit changes anything. */
export const stepValues = (steps: (StepValues & { id?: string })[]) => JSON.stringify(steps.map((s) => [s.id ?? null, s.recipeId, s.name, s.days]));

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

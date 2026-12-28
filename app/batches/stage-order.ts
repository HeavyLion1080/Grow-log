import type { EventType } from "@/db/event-types";

/** Every step a batch can go through after it starts, in order. One batch uses stepsFor. */
const STEPS = [
  "rooted",
  "to_veg",
  "flipped",
  "flowering",
  "harvested",
  "frozen",
  "dry_done",
  "archived",
] as const satisfies readonly EventType[];
export type Step = (typeof STEPS)[number];

// Reads on from "This batch has already …".
const DONE: Record<Step, string> = {
  rooted: "rooted",
  to_veg: "gone to veg",
  flipped: "been flipped",
  flowering: "started flowering",
  harvested: "been harvested",
  frozen: "been harvested",
  dry_done: "finished drying",
  archived: "been archived",
};

export function isStep(value: unknown): value is Step {
  return STEPS.some((step) => step === value);
}

/** The steps for a strain, in order, with one harvest: what it's for is asked on its form (T127). Autoflowers start flowering by themselves instead of by a flip. */
export function stepsFor(isAutoflower: boolean): Step[] {
  return STEPS.filter((step) => step !== "frozen" && step !== (isAutoflower ? "flipped" : "flowering"));
}

/** In the order of the grow, freezing is a harvest like any other. */
const asHarvest = <T extends EventType>(type: T) => (type === "frozen" ? "harvested" : type) as Exclude<T, "frozen"> | "harvested";

/** Why a step can't be logged on this kind of strain, or undefined if it can. */
export function stepBlocker(step: Step, isAutoflower: boolean): string | undefined {
  if (stepsFor(isAutoflower).includes(asHarvest(step))) return undefined;
  return isAutoflower
    ? "Autoflowers aren't flipped. Log Started flowering instead."
    : "Only autoflowers log Started flowering. Log Flip instead.";
}

/** True if `type` is a step that comes after `step` in the grow. */
export function isLaterStep(type: EventType, step: Step): boolean {
  return isStep(type) && STEPS.indexOf(type) > STEPS.indexOf(step);
}

/**
 * Why logging a step looks out of order, or undefined if it looks fine.
 * `steps` are the ones for the batch's strain, from stepsFor.
 * `logged` is every event type on the batch, `before` only those up to the step's date.
 * `isDateFix`: the step is already logged and only gets a new date. Then a step before it that was
 * never logged isn't asked about, since the date doesn't change that (e.g. imported clones with no
 * rooted date). It still is if it was logged and would come after the new date.
 */
export function orderWarning(
  picked: Step,
  steps: Step[],
  loggedTypes: EventType[],
  beforeTypes: EventType[],
  { isDateFix = false } = {},
): string | undefined {
  const step = asHarvest(picked);
  const [logged, before] = [loggedTypes.map(asHarvest), beforeTypes.map(asHarvest)] as EventType[][];
  const warnings: string[] = [];
  const index = steps.indexOf(step);

  if (logged.includes(step)) warnings.push(`This batch has already ${DONE[step]}.`);

  const laterStep = steps.slice(index + 1).findLast((s) => before.includes(s));
  if (laterStep) warnings.push(`This batch had already ${DONE[laterStep]} by that date.`);

  // A batch can be archived at any point, and only clones root.
  const previous = step === "archived" ? undefined : steps[index - 1];
  const isExpected = previous !== "rooted" || logged.includes("cloned");
  const isAskedAbout = !isDateFix || logged.includes(previous ?? step);
  if (previous && isExpected && isAskedAbout && !before.includes(previous)) {
    warnings.push(`This batch hadn't ${DONE[previous]} by that date.`);
  }

  return warnings.length > 0 ? warnings.join(" ") : undefined;
}

import type { EventType } from "@/db/event-types";

/** The steps a batch goes through after it starts, in order. */
export const STEPS = [
  "rooted",
  "to_veg",
  "flipped",
  "harvested",
  "dry_done",
  "archived",
] as const satisfies readonly EventType[];
export type Step = (typeof STEPS)[number];

// Reads on from "This batch has already …".
const DONE: Record<Step, string> = {
  rooted: "rooted",
  to_veg: "gone to veg",
  flipped: "been flipped",
  harvested: "been harvested",
  dry_done: "finished drying",
  archived: "been archived",
};

export function isStep(value: unknown): value is Step {
  return STEPS.some((step) => step === value);
}

/** True if `type` is a step that comes after `step` in the grow. */
export function isLaterStep(type: EventType, step: Step): boolean {
  return isStep(type) && STEPS.indexOf(type) > STEPS.indexOf(step);
}

/**
 * Why logging a step looks out of order, or undefined if it looks fine.
 * `logged` is every event type on the batch, `before` only those up to the step's date.
 */
export function orderWarning(
  step: Step,
  logged: EventType[],
  before: EventType[],
): string | undefined {
  const warnings: string[] = [];
  const index = STEPS.indexOf(step);

  if (logged.includes(step)) warnings.push(`This batch has already ${DONE[step]}.`);

  const laterStep = STEPS.slice(index + 1).findLast((s) => before.includes(s));
  if (laterStep) warnings.push(`This batch had already ${DONE[laterStep]} by that date.`);

  // A batch can be archived at any point, and only clones root.
  const previous = step === "archived" ? undefined : STEPS[index - 1];
  const isExpected = previous !== "rooted" || logged.includes("cloned");
  if (previous && isExpected && !before.includes(previous)) {
    warnings.push(`This batch hadn't ${DONE[previous]} by that date.`);
  }

  return warnings.length > 0 ? warnings.join(" ") : undefined;
}

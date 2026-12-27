// The steps of setting up a new app (T13d). Which one shows is only in the page's link, so Back,
// a reload and coming back later work, and nothing about it is stored. Pure, so it's tested.

/** Whether plants are growing already, or the grower starts fresh. */
export type Garden = "new" | "existing";
/** Weighing comes last: a first-time grower has nothing to weigh yet. */
export const STEPS = ["rooms", "strains", "plants", "weighing", "done"] as const;
export type Step = (typeof STEPS)[number];
export const STEP_NAMES: Record<Step, string> = {
  rooms: "Rooms",
  strains: "Strains",
  plants: "Plants",
  weighing: "Weighing",
  done: "Done",
};

type Params = { garden?: string | string[]; step?: string | string[] };
export type SetupCounts = { rooms: number; strains: number; batches: number };

/** The first step with nothing in it yet, for someone who stopped halfway. */
export function firstOpenStep(counts: SetupCounts): Step {
  if (counts.rooms === 0) return "rooms";
  if (counts.strains === 0) return "strains";
  return "plants";
}

/**
 * What the link asks for. No garden means the first question. A link without a step, or with one it
 * doesn't know, gets the first open one with `isMissing`: the page then puts it in the link, or
 * adding a room would jump to the next step by itself.
 */
export function readSetup(
  params: Params,
  counts: SetupCounts,
): { garden: Garden; step: Step; isMissing: boolean } | undefined {
  const { garden, step } = params;
  if (garden !== "new" && garden !== "existing") return undefined;
  const asked = STEPS.find((s) => s === step);
  return { garden, step: asked ?? firstOpenStep(counts), isMissing: !asked };
}

export const setupHref = (garden: Garden, step: Step) => `/setup?garden=${garden}&step=${step}`;

/** The link back and on from a step, and what the one going on says. */
export function setupLinks(
  garden: Garden,
  step: Step,
  counts: SetupCounts,
): { back: string; next?: { href: string; label: string } } {
  const at = STEPS.indexOf(step);
  const back = at === 0 ? "/setup" : setupHref(garden, STEPS[at - 1]);
  if (step === "done") return { back };
  const next = STEPS[at + 1];
  const has = { rooms: counts.rooms, strains: counts.strains, plants: counts.batches, weighing: 0 }[step];
  return {
    back,
    next: { href: setupHref(garden, next), label: has > 0 ? `Next: ${STEP_NAMES[next]}` : "Skip for now" },
  };
}

/** Which forms can add plants yet. Pop seeds makes its own phenos; the others need one to pick. */
export function plantForms(have: {
  roomsWithZones: number;
  strains: number;
  strainsWithPhenos: number;
}): { needs?: "rooms" | "strains"; canPickPheno: boolean } {
  const needs = have.roomsWithZones === 0 ? "rooms" : have.strains === 0 ? "strains" : undefined;
  return { needs, canPickPheno: have.strainsWithPhenos > 0 };
}

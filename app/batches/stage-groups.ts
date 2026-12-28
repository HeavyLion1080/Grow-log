import { isPutAway } from "./batch-status";
import type { Stage } from "./batch-status";

// The home page's groups: what's growing right now, by stage.

export const GROWING = ["Seedling", "Clone", "Veg", "Flower", "Drying"] as const satisfies Stage[];
export type GroupName = (typeof GROWING)[number] | "No stage yet";

export type GroupBatch = {
  stage?: Stage;
  /** Undefined if its start date is unknown, or if it has no stage yet. */
  stageStartedAt?: Date;
  isMother: boolean;
  isSplitUndone: boolean;
  /** Set on a batch that was split. Its plants are in the new batches. */
  splitInto?: unknown[];
};

export type StageGroup<T> = { name: GroupName; batches: T[]; plantCount: number };

/**
 * Groups the batches that are still growing or drying by stage, in grow order, without empty
 * groups. The longest in the stage comes first, so the highest flower day is on top. Batches that
 * started it at the same moment, like seedlings from one pop, keep the order given. Ones with an
 * unknown start date go after those with a day number.
 */
export function stageGroups<T extends GroupBatch & { plantCount: number }>(
  batches: T[],
): { groups: StageGroup<T>[]; driedCount: number } {
  const current = batches.filter((b) => !b.isSplitUndone && !b.splitInto);
  const names: GroupName[] = [...GROWING, "No stage yet"];
  const groups = names.flatMap((name) => {
    const inGroup = current.filter((b) => (b.stage ?? "No stage yet") === name);
    if (inGroup.length === 0) return [];
    return [
      {
        name,
        batches: inGroup.sort(byDaysInStage),
        plantCount: inGroup.reduce((sum, b) => sum + b.plantCount, 0),
      },
    ];
  });
  return { groups, driedCount: current.filter((b) => isPutAway(b.stage)).length };
}

/**
 * Most days in the stage first, unknown start dates after those. Mothers stay in clone or veg for
 * good, so there they go below the batches that move on. One that was flowered out is sorted by its
 * day like any other. The Batches page sorts with this too, so both pages have the same order.
 */
export function byDaysInStage(a: StageDays, b: StageDays): number {
  return Number(isKeptMother(a)) - Number(isKeptMother(b)) || longestFirst(a, b);
}

type StageDays = Pick<GroupBatch, "stage" | "stageStartedAt" | "isMother">;

/** A mother kept to take cuts from: in clone or veg. One flowered out isn't any more (T166). */
export function isKeptMother({ stage, isMother }: Pick<GroupBatch, "stage" | "isMother">): boolean {
  return isMother && (stage === "Clone" || stage === "Veg");
}

function longestFirst({ stageStartedAt: a }: StageDays, { stageStartedAt: b }: StageDays): number {
  if (!a || !b) return Number(!a) - Number(!b);
  return a.getTime() - b.getTime();
}

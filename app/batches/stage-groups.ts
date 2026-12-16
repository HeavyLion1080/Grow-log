import type { Stage } from "./batch-status";

// The home page's groups: what's growing right now, by stage.

const GROWING = ["Seedling", "Clone", "Veg", "Flower", "Drying"] as const satisfies Stage[];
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
        batches: inGroup.sort((a, b) => mothersLast(name, a, b) || longestFirst(a, b)),
        plantCount: inGroup.reduce((sum, b) => sum + b.plantCount, 0),
      },
    ];
  });
  return { groups, driedCount: current.filter((b) => b.stage === "Dried").length };
}

/**
 * Mothers stay in clone or veg for good, so there they go below the batches that move on.
 * One that was flowered out is sorted by its day like any other.
 */
function mothersLast(name: GroupName, a: GroupBatch, b: GroupBatch): number {
  if (name !== "Clone" && name !== "Veg") return 0;
  return Number(a.isMother) - Number(b.isMother);
}

function longestFirst({ stageStartedAt: a }: GroupBatch, { stageStartedAt: b }: GroupBatch): number {
  if (!a || !b) return Number(!a) - Number(!b);
  return a.getTime() - b.getTime();
}

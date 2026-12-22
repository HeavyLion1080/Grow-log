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
        batches: inGroup.sort(byDaysInStage),
        plantCount: inGroup.reduce((sum, b) => sum + b.plantCount, 0),
      },
    ];
  });
  return { groups, driedCount: current.filter((b) => b.stage === "Dried").length };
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

function isKeptMother({ stage, isMother }: StageDays): boolean {
  return isMother && (stage === "Clone" || stage === "Veg");
}

function longestFirst({ stageStartedAt: a }: StageDays, { stageStartedAt: b }: StageDays): number {
  if (!a || !b) return Number(!a) - Number(!b);
  return a.getTime() - b.getTime();
}

/** A line on Home: one batch, or a seed pop folded into one (T48). */
export type HomeLine<T> = { kind: "batch"; batch: T } | { kind: "pop"; seedPopId: string; batches: T[] };

/**
 * A stage group's batches as Home lists them (T48): 2 or more batches of one seed pop fold into
 * one line, where its first one was, so the group's order stays. Mothers and keepers' batches stay
 * on their own lines, since those are the ones a grower watches. Clones have no seed pop, so they
 * never fold (T168).
 */
export function homeLines<T extends { seedPopId: string | null; isMother: boolean; isKeeper: boolean }>(
  batches: T[],
): HomeLine<T>[] {
  const folds = (b: T) => b.seedPopId !== null && !b.isMother && !b.isKeeper;
  const counts = new Map<string, number>();
  for (const b of batches) if (folds(b)) counts.set(b.seedPopId!, (counts.get(b.seedPopId!) ?? 0) + 1);

  const lines: HomeLine<T>[] = [];
  const pops = new Map<string, T[]>();
  for (const b of batches) {
    if (!folds(b) || counts.get(b.seedPopId!)! < 2) {
      lines.push({ kind: "batch", batch: b });
      continue;
    }
    const pop = pops.get(b.seedPopId!);
    if (pop) {
      pop.push(b);
      continue;
    }
    const first = [b];
    pops.set(b.seedPopId!, first);
    lines.push({ kind: "pop", seedPopId: b.seedPopId!, batches: first });
  }
  return lines;
}

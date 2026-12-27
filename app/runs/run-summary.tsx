import { batchAndPlantCount, plantTotal } from "../batches/batch-count";
import type { Stage } from "../batches/batch-status";
import { StageDayRange } from "../batches/stage-day";
import { GROWING } from "../batches/stage-groups";

/** What a run lists and counts: not a split original, whose new batches are in it, or an undone split's. */
export function countsInRun(b: { isSplitUndone: boolean; splitInto?: unknown }): boolean {
  return !b.isSplitUndone && !b.splitInto;
}

type SummaryBatch = {
  stage?: Stage;
  plantCount: number;
  isMother: boolean;
  stageStartedAt?: Date;
  isStageStartEstimated: boolean;
};

/**
 * A run's batches and plants, and the days of each stage, e.g. "8 batches (40 plants)" and "Flower
 * day 20 to 23 (weeks 3 to 4)". Mothers are counted on their own, since they'd stretch the days.
 */
export function RunSummary({ batches }: { batches: SummaryBatch[] }) {
  if (batches.length === 0) return <p className="text-sm text-zinc-500">No batches yet</p>;
  const growing = batches.filter((b) => GROWING.some((s) => s === b.stage));
  const mothers = growing.filter((b) => b.isMother).length;
  const done = batches.length - growing.length;
  return (
    <div className="text-sm text-zinc-600 dark:text-zinc-400">
      <p>{batchAndPlantCount(batches.length, plantTotal(batches))}</p>
      {GROWING.map((stage) => {
        const inStage = growing.filter((b) => b.stage === stage && !b.isMother);
        if (inStage.length === 0) return null;
        return (
          <p key={stage}>
            <StageDayRange
              stage={stage}
              starts={inStage.map((b) => ({ startedAt: b.stageStartedAt, isEstimated: b.isStageStartEstimated }))}
            />
          </p>
        );
      })}
      {mothers > 0 && <p>{mothers} {mothers === 1 ? "mother" : "mothers"}</p>}
      {done > 0 && <p>{done} dried or archived</p>}
    </div>
  );
}

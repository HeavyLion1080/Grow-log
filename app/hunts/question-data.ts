import type { RatingAspect } from "@/db/see-and-do";
import type { loadBatches } from "../batches/batch-data";
import { batchStatus } from "../batches/batch-status";
import { countsInRun } from "../runs/run-summary";
import { backupsOf, lostBackup } from "./hunt-checks";
import type { loadHunts } from "./hunt-data";
import { ASKED_EVENTS, type QuestionPlant, type WeekPlant } from "./hunt-questions";

type Batch = Awaited<ReturnType<typeof loadBatches>>["batches"][number];
type Hunt = Awaited<ReturnType<typeof loadHunts>>[number];

/** What the week's scores go by, next to the plant's stage and ratings. */
export function weekFields(b: Batch, hunt: Hunt): Pick<WeekPlant, "hasSprouted" | "isAsked" | "skipped"> {
  const isKept = b.isMother && b.stage !== "Flower" && b.stage !== "Dried";
  return {
    hasSprouted: b.history.some((e) => e.type === "sprouted"),
    isAsked: b.sex !== "male" && b.phenoStatus !== "dropped" && !isKept && b.plantCount > 0,
    skipped: [...hunt.skipped, ...(hunt.skippedOn.get(b.id) ?? [])],
  };
}

/** A hunt's plants with only what its questions need, not every batch's history. */
export function questionPlants(hunt: Hunt, batches: Batch[]): QuestionPlant[] {
  const counting = batches.filter(countsInRun).map((b) => ({
    ...b,
    lastStage: b.stage === "Archived" ? batchStatus(0, b.history.filter((e) => e.type !== "archived")).stage : b.stage,
  }));
  return counting
    .filter((b) => hunt.batchIds.has(b.id) && b.stage !== "Archived")
    .map((b) => ({
      id: b.id,
      name: `${b.strainName} #${b.phenoNumber}`,
      label: b.label,
      stage: b.stage,
      stageStartedAt: b.stageStartedAt,
      ...weekFields(b, hunt),
      isRooted: b.isRooted,
      isAutoflower: b.isAutoflower,
      isSexKnown: b.sex !== null,
      isMother: b.isMother,
      hasBackup: backupsOf(b, counting, hunt.batchIds).length > 0,
      isBackupLost: lostBackup(b, counting, hunt.batchIds),
      ratings: b.history.filter((e) => e.type === "rating").map((e) => ({ aspect: e.aspect as RatingAspect, occurredAt: e.occurredAt })),
      events: b.history
        .filter((e) => ASKED_EVENTS.includes(e.type))
        .map((e) => ({
          type: e.type,
          occurredAt: e.occurredAt,
          hasWeight: e.weightGrams !== null,
          isUnfinished: e.aspect === "more",
          isTrimmedWet: e.weighedAs === "trimmed_on_stems" || e.weighedAs === "buds_only",
        })),
    }));
}

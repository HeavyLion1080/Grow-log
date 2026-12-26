import type { EventType } from "@/db/event-types";
import { isCurrent, type Stage } from "./batch-status";
import { isUnknownStart } from "./day-counter";
import { dayIn } from "./event-time";

// Batches that a new one looks like a duplicate of. Worked out, never stored. A new clone batch is
// compared by the day it was cut (T181), one that's already growing by its stage now (T183).

/** A current clone batch, as the Add batch form and its save check it. */
export type Cut = {
  phenoId: string;
  label: string;
  plantCount: number;
  cutAt: Date;
  isEstimated: boolean;
  /** Where it is now. */
  zoneId?: string;
  zoneName?: string;
};

type CutBatch = {
  phenoId: string;
  label: string;
  plantCount: number;
  stage?: Stage;
  isSplitUndone: boolean;
  splitInto?: unknown;
  zoneId?: string;
  /** Events that still count, with those carried over from before a split, oldest first. */
  history: { type: EventType; occurredAt: Date; isEstimated: boolean; notes: string | null }[];
};

/**
 * Every current batch that started as a clone, with when it was cut. A batch made by a split counts
 * at its own zone, with the cut carried over; its original and an undone split's don't count. One
 * with an unknown cut date is left out, since that date only stands in for one.
 */
export function cutsOf(batches: CutBatch[], zoneName: (id: string) => string | undefined): Cut[] {
  return batches.flatMap((b) => {
    if (!isCurrent(b)) return [];
    const cloned = b.history.find((e) => e.type === "cloned");
    if (!cloned || isUnknownStart(cloned)) return [];
    return [
      {
        phenoId: b.phenoId,
        label: b.label,
        plantCount: b.plantCount,
        cutAt: cloned.occurredAt,
        isEstimated: cloned.isEstimated,
        zoneId: b.zoneId,
        zoneName: b.zoneId ? zoneName(b.zoneId) : undefined,
      },
    ];
  });
}

/** The pheno's batches cut on `day` (YYYY-MM-DD) on the device's calendar. */
export function sameDayCuts(cuts: Cut[], phenoId: string, day: string, timeZone: string): Cut[] {
  return cuts.filter((c) => c.phenoId === phenoId && dayIn(timeZone, c.cutAt) === day);
}

/** One of those already in `zoneId`, so a new batch there looks like a duplicate. */
export function duplicateCut(
  cuts: Cut[],
  phenoId: string,
  day: string,
  timeZone: string,
  zoneId: string,
): Cut | undefined {
  return sameDayCuts(cuts, phenoId, day, timeZone).find((c) => c.zoneId === zoneId);
}

/**
 * A current batch of the pheno that's in this stage and zone now, so one added with Add existing
 * batch looks like the same plants entered twice (T183). Dates aren't compared, since they're often
 * guesses.
 */
export function duplicateExisting<
  T extends Omit<CutBatch, "history"> & { isMother: boolean },
>(batches: T[], phenoId: string, stage: Stage, zoneId: string): T | undefined {
  return batches.find(
    (b) => isCurrent(b) && b.phenoId === phenoId && b.stage === stage && b.zoneId === zoneId,
  );
}

/** The question asked before saving it. Sent back to accept it, like `duplicateQuestion`. */
export function existingQuestion(
  name: string,
  batch: { label: string; plantCount: number; stage?: Stage; isMother: boolean },
  zoneName: string | undefined,
): string {
  const where = zoneName ? ` in ${zoneName}` : "";
  const plants =
    batch.plantCount === 0
      ? "no plants left"
      : `${batch.plantCount} ${batch.plantCount === 1 ? "plant" : "plants"}`;
  const mother = batch.isMother ? ", a mother" : "";
  return `You already have ${name}${where}, in ${batch.stage?.toLowerCase()}: ${batch.label} (${plants}${mother}). This looks like a duplicate. Add it anyway?`;
}

/** The question asked before saving a likely duplicate. Sent back to accept it. */
export function duplicateQuestion(name: string, dayText: string, cut: Cut): string {
  const where = cut.zoneName ? ` in ${cut.zoneName}` : "";
  return `You already have ${name} cut ${dayText}${where}: ${cut.label}. This looks like a duplicate. Add it anyway?`;
}

import type { EventType } from "@/db/event-types";
import { isCurrent, type Stage } from "./batch-status";
import { isUnknownStart } from "./day-counter";
import { dayIn } from "./event-time";

// Clone batches of a pheno cut on the day a new one is added (T181). Worked out, never stored.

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

/** The question asked before saving a likely duplicate. Sent back to accept it. */
export function duplicateQuestion(name: string, dayText: string, cut: Cut): string {
  const where = cut.zoneName ? ` in ${cut.zoneName}` : "";
  return `You already have ${name} cut ${dayText}${where}: ${cut.label}. This looks like a duplicate. Add it anyway?`;
}

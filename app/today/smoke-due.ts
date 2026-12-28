import type { loadBatches } from "../batches/batch-data";
import { CURE_DAYS } from "../batches/smoke";
import { isCurrent } from "../batches/batch-status";
import type { CornerCounts } from "../../db/corners";
import { countsInRun } from "../runs/run-summary";
import { toProfile } from "../phenos/profile-data";
import { chartsOf, overall, rankScore } from "../phenos/plant-chart";

// Dried batches nobody smoked yet (T260), and how their pheno was rated, so the best is tried first.

export type SmokeDue = {
  id: string;
  name: string;
  label: string;
  dryAt: Date;
  isEstimated: boolean;
  /** No batch of this pheno was ever smoked. */
  isUntried: boolean;
  /** Its pheno's overall score, once enough of it is scored to rank it. */
  score?: number;
};

type Batch = Awaited<ReturnType<typeof loadBatches>>["batches"][number];

export function smokeDue(batches: Batch[], counts: CornerCounts = {}): SmokeDue[] {
  const counting = batches.filter(countsInRun);
  const waiting = counting.flatMap((b) => {
    // Nobody is choosing between males, or phenos already dropped.
    if (!isCurrent(b) || b.stage !== "Dried" || b.sex === "male" || b.phenoStatus === "dropped") return [];
    const at = b.history.findLastIndex((e) => e.type === "dry_done");
    if (at < 0 || b.history.slice(at).some((e) => e.type === "smoke_review")) return [];
    return [{ b, dry: b.history[at] }];
  });
  const phenos = [...new Set(waiting.map(({ b }) => b.phenoId))];
  const own = phenos.map((id) => counting.filter((b) => b.phenoId === id));
  const charts = chartsOf(own.map((o) => o.map(toProfile)), { isWetFine: false, counts });
  return waiting.map(({ b, dry }) => {
    const i = phenos.indexOf(b.phenoId);
    const isRanked = rankScore({ name: "", isMale: false, chart: charts[i] }, "overall") !== undefined;
    return {
      id: b.id,
      name: `${b.strainName} #${b.phenoNumber}`,
      label: b.label,
      dryAt: dry.occurredAt,
      isEstimated: dry.isEstimated,
      isUntried: !own[i].some((x) => x.history.some((e) => e.type === "smoke_review")),
      score: isRanked ? overall(charts[i]) : undefined,
    };
  });
}

/** After this long it's only in the list that opens, so a batch nobody will smoke doesn't keep asking. */
const ASKED_UNTIL = 60;
const SHOWN = 3;

/** What to smoke today: never tried first, then the best rated, then the longest in the jar. */
export function smokeLists<T extends Pick<SmokeDue, "isUntried" | "score">>(due: (T & { days: number })[]): { shown: (T & { days: number })[]; more: (T & { days: number })[] } {
  const ready = due
    .filter((d) => d.days >= CURE_DAYS)
    .sort((a, b) => Number(b.isUntried) - Number(a.isUntried) || (b.score ?? 0) - (a.score ?? 0) || b.days - a.days);
  const shown = ready.filter((d) => d.days <= ASKED_UNTIL).slice(0, SHOWN);
  return { shown, more: ready.filter((d) => !shown.includes(d)) };
}

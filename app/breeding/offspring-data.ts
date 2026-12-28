import type { CornerCounts } from "@/db/corners";
import type { loadBatches } from "../batches/batch-data";
import { chartsOf } from "../phenos/plant-chart";
import { batchesOfPheno, toProfile } from "../phenos/profile-data";
import type { Breeding } from "./breeding-data";
import type { CrossParents, Offspring } from "./offspring";

/** Every plant that was grown from the seeds of a cross, with its scores next to all the others' (T123). Server-side only. */
export function offspringOf(breeding: Breeding, batches: Awaited<ReturnType<typeof loadBatches>>["batches"], counts?: CornerCounts): { crosses: CrossParents[]; offspring: Offspring[] } {
  const grown = breeding.lots.flatMap((lot) =>
    lot.crossId && breeding.crossById(lot.crossId)
      ? breeding.phenosOf(lot.id).flatMap((p) => {
          const own = batchesOfPheno(batches, p.id);
          return own.length > 0 ? [{ id: p.id, crossId: lot.crossId!, own }] : [];
        })
      : [],
  );
  const charts = chartsOf(grown.map((g) => g.own.map(toProfile)), { isWetFine: false, counts });
  return {
    crosses: breeding.crosses.map((c) => ({ id: c.id, mother: c.motherPhenoId, father: c.fatherPhenoId })),
    offspring: grown.map((g, i) => ({ id: g.id, crossId: g.crossId, status: g.own[0].phenoStatus, isGrown: g.own[0].phenoStatus !== "undecided" || g.own.some((b) => b.isHarvested), chart: charts[i] })),
  };
}

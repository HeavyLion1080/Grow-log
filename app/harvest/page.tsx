import { requirePageAccess } from "@/app/access/require-access";
import { HomeAndBack } from "@/app/home-link";
import { Suspense } from "react";
import { connection } from "next/server";
import { loadBatches } from "../batches/batch-data";
import { isCurrent } from "../batches/batch-status";
import { HarvestScreen } from "./harvest-screen";

async function Harvest() {
  await connection();
  await requirePageAccess();

  const { batches, roomOptions, zoneNames } = await loadBatches();
  const nameOf = (b: (typeof batches)[number]) => `${b.strainName} #${b.phenoNumber}`;

  return (
    <HarvestScreen
      inFlower={batches
        .filter((b) => isCurrent(b) && b.stage === "Flower")
        .map((b) => ({
          id: b.id,
          name: nameOf(b),
          label: b.label,
          zoneId: b.zoneId,
          plantCount: b.plantCount,
          stageStartedAt: b.stageStartedAt,
          isStageStartEstimated: b.isStageStartEstimated,
        }))}
      // Also batches that were split or archived since, so the count doesn't go down.
      harvests={batches.flatMap((b) =>
        b.ownHarvest && !b.isSplitUndone
          ? [
              {
                id: b.id,
                name: nameOf(b),
                label: b.label,
                occurredAt: b.ownHarvest.occurredAt,
                isEstimated: b.ownHarvest.isEstimated,
                weightGrams: b.ownHarvest.weightGrams,
                weighedAs: b.ownHarvest.weighedAs,
              },
            ]
          : [],
      )}
      zones={roomOptions.flatMap((r) =>
        r.tables.flatMap((t) =>
          t.zones.map((z) => ({ id: z.id, name: zoneNames.get(z.id) ?? z.label })),
        ),
      )}
    />
  );
}

export default function HarvestPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <HomeAndBack href="/batches">Batches</HomeAndBack>
      <h1 className="text-2xl font-semibold">Harvest</h1>
      <Suspense fallback={<p className="text-zinc-500">Loading batches…</p>}>
        <Harvest />
      </Suspense>
    </main>
  );
}

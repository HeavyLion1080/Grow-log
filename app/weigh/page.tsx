import { loadSprays } from "@/app/programs/spray-data";
import { SprayProvider } from "@/app/programs/spray-views";
import { requirePageAccess } from "@/app/access/require-access";
import { HomeLink } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { Suspense } from "react";
import { connection } from "next/server";
import { loadBatches } from "../batches/batch-data";
import { isHarvest, isCurrent } from "../batches/batch-status";
import { ForgetListView } from "../batches/list-link";
import { isWeightType } from "../batches/weights";
import { databaseBadge } from "../database-badge";
import { WeighedAsProvider } from "../batches/weighed-as-default";
import { loadSettings } from "../settings/load-settings";
import { taggedBatches } from "../plants/tagged-batches";
import { TaggedProvider } from "../plants/tagged-question";
import { WeighScreen } from "./weigh-screen";
import type { ZonePlace } from "./weigh-rows";

/**
 * Harvest day on a phone (T28): a wet weight for one batch after another, room by room, without
 * opening each batch's page. The same for dry weights at the end of the dry.
 */
async function Weigh() {
  await connection();
  await requirePageAccess();

  const [{ batches, roomOptions }, settings] = await Promise.all([loadBatches(), loadSettings()]);
  const places: [string, ZonePlace][] = roomOptions.flatMap((r) =>
    r.tables.flatMap((t) =>
      t.zones.map((z) => [
        z.id,
        { roomId: r.id, roomName: r.name, tableName: t.name, label: z.label, spot: z.spot },
      ] as [string, ZonePlace]),
    ),
  );

  const growing = batches.filter((b) => isCurrent(b) && !b.isHarvested);
  const sprayed = await loadSprays(growing, batches);

  return (
    <SprayProvider sprayed={sprayed}>
    <WeighedAsProvider value={settings.weighedAs}>
      <TaggedProvider batches={taggedBatches(batches.filter(isCurrent))}>
      <WeighScreen
        batches={batches.filter(isCurrent).map((b) => {
          // The batch's own, so a weight can be added or undone on it. voidChoices are newest first.
          const own = b.voidChoices
            .filter((e) => isWeightType(e.type) || e.type === "trimmed" || e.type === "height")
            .toReversed()
            .map(({ id, type, occurredAt, weightGrams, weighedAs, heightCm, aspect }) => ({
              id,
              type,
              occurredAt,
              weightGrams,
              weighedAs,
              heightCm,
              isMore: aspect === "more",
            }));
          return {
            id: b.id,
            name: `${b.strainName} #${b.phenoNumber}`,
            label: b.label,
            stage: b.stage,
            zoneId: b.zoneId,
            plantCount: b.plantCount,
            stageStartedAt: b.stageStartedAt,
            isStageStartEstimated: b.isStageStartEstimated,
            harvests: own.filter((e) => isHarvest(e.type)),
            dryDones: own.filter((e) => e.type === "dry_done"),
            trims: own.filter((e) => e.type === "trimmed"),
            heights: own.filter((e) => e.type === "height"),
            canShowPistils: b.stage === "Flower" && b.canShowPistils && !b.history.slice(b.history.findLastIndex((e) => e.type === "flipped")).some((e) => e.type === "first_pistils"),
          };
        })}
        places={places}
        roomOrder={roomOptions.map((r) => r.id)}
        // Next to every Save, since the strip at the top scrolls away (T13c15).
        isTestDatabase={databaseBadge(process.env) === "dev"}
      />
      </TaggedProvider>
    </WeighedAsProvider>
    </SprayProvider>
  );
}

export default function WeighPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <ForgetListView />
      <HomeLink />
      {/* E.g. harvests logged on another phone (T156). */}
      <ReloadOnReturn />
      <h1 className="text-2xl font-semibold">Weights and heights</h1>
      <Suspense fallback={<p className="text-zinc-500">Loading batches…</p>}>
        <Weigh />
      </Suspense>
    </main>
  );
}

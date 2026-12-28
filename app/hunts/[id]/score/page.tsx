import { isPutAway } from "../../../batches/batch-status";
import { requirePageAccess } from "@/app/access/require-access";
import { databaseBadge } from "@/app/database-badge";
import { HomeAndBack } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import type { RatingAspect } from "@/db/see-and-do";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { loadBatches } from "../../../batches/batch-data";
import { ScoreWordsProvider } from "../../../batches/score-words";
import { loadSettings } from "../../../settings/load-settings";
import { TestDatabaseProvider } from "../../../batches/test-database";
import { countsInRun } from "../../../runs/run-summary";
import type { ZonePlace } from "../../../weigh/weigh-rows";
import { loadHunts } from "../../hunt-data";
import { weekFields } from "../../question-data";
import { ScoreScreen } from "./score-screen";

/** The plants of a hunt that are still growing, scored one after another (T307). */
async function Score({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection();
  await requirePageAccess();
  const [hunts, { batches, roomOptions }, settings] = await Promise.all([loadHunts(), loadBatches(), loadSettings()]);
  const hunt = hunts.find((h) => h.id === id.toLowerCase());
  if (!hunt) notFound();

  const growing = batches.filter(
    (b) =>
      countsInRun(b) &&
      hunt.batchIds.has(b.id) &&
      b.plantCount > 0 &&
      b.stage !== "Drying" &&
      !isPutAway(b.stage) &&
      b.stage !== "Archived",
  );
  const places = roomOptions.flatMap((r) =>
    r.tables.flatMap((t) =>
      t.zones.map((z): [string, ZonePlace] => [
        z.id,
        { roomId: r.id, roomName: r.name, tableName: t.name, label: z.label, spot: z.spot },
      ]),
    ),
  );
  return (
    <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
      <div>
        <h1 className="text-2xl font-semibold">Score plants</h1>
        <p className="text-sm text-zinc-600 wrap-anywhere dark:text-zinc-400">{hunt.name}</p>
      </div>
      <ScoreWordsProvider own={settings.scoreWords}>
      <ScoreScreen
        huntId={hunt.id}
        plants={growing.map((b) => ({
          id: b.id,
          name: `${b.strainName} #${b.phenoNumber}`,
          label: b.label,
          zoneId: b.zoneId,
          stage: b.stage,
          stageStartedAt: b.stageStartedAt,
          isStageStartEstimated: b.isStageStartEstimated,
          plantCount: b.plantCount,
          isControl: hunt.controlIds.has(b.id),
          hasFlowered: b.hasFlowered,
          ...weekFields(b, hunt),
          ratings: b.history
            .filter((e) => e.type === "rating" && e.score !== null)
            .map((e) => ({
              id: e.id,
              batchId: e.batchId,
              aspect: e.aspect as RatingAspect,
              score: e.score!,
              cloudyPercent: e.cloudyPercent,
              detail: e.detail,
              occurredAt: e.occurredAt,
              createdAt: e.createdAt,
            })),
        }))}
        places={places}
        roomOrder={roomOptions.map((r) => r.id)}
      />
      </ScoreWordsProvider>
    </TestDatabaseProvider>
  );
}

async function Back({ params }: { params: Promise<{ id: string }> }) {
  return <HomeAndBack href={`/hunts/${(await params).id}`}>Back to the hunt</HomeAndBack>;
}

export default function ScorePage({ params }: PageProps<"/hunts/[id]/score">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <Suspense>
        <Back params={params} />
      </Suspense>
      <ReloadOnReturn />
      <Suspense fallback={<p className="text-zinc-500">Loading plants…</p>}>
        <Score params={params} />
      </Suspense>
    </main>
  );
}

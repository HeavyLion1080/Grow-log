import { requirePageAccess } from "@/app/access/require-access";
import { databaseBadge } from "@/app/database-badge";
import { HomeAndBack } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { db } from "@/db";
import { runs } from "@/db/schema";
import { plantCountLabel } from "../../batches/batch-count";
import { loadBatches } from "../../batches/batch-data";
import { isPutAway, isCurrent } from "../../batches/batch-status";
import { StageDay } from "../../batches/stage-day";
import { byDaysInStage, GROWING } from "../../batches/stage-groups";
import { tagClass } from "../../batches/tag-class";
import { TestDatabaseProvider } from "../../batches/test-database";
import { tapLinkClass } from "../../tap-size";
import { RunActions } from "../run-actions";
import type { PickBatch } from "../run-batches-form";
import { flipCheck, isFinished, RUN_DATE_STEPS } from "../run-checks";
import { RunDates, type RunDateOption } from "../run-dates";
import { loadSchedules } from "../../schedules/schedule-data";
import { EditRun } from "../run-form";
import { SchedulePick } from "../schedule-pick";
import { loadPhotos } from "../../photos/photo-data";
import { hasPhotos } from "../../photos/storage";
import { RunPhotos } from "../../photos/week-lines";
import { RunYield } from "../run-yield";
import { loadPastRun } from "../../today/load-past";
import { LeftRun, PastTasks } from "../../today/past-list";
import { countsInRun, RunSummary } from "../run-summary";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Batch = Awaited<ReturnType<typeof loadBatches>>["batches"][number];

/** Only what the forms show, so the page doesn't send every batch's history. */
const pick = (b: Batch): PickBatch => ({
  id: b.id,
  zoneId: b.zoneId,
  label: b.label,
  strainName: b.strainName,
  phenoNumber: b.phenoNumber,
  stage: b.stage,
  stageStartedAt: b.stageStartedAt,
  isStageStartEstimated: b.isStageStartEstimated,
  isMother: b.isMother,
  plantCount: b.plantCount,
});

async function RunDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection();
  await requirePageAccess();
  // Postgres refuses a malformed UUID, so check it first and show "not found" instead.
  if (!UUID.test(id)) notFound();
  const [[run], { batches, roomOptions, zoneNames, stageEvents }, schedules] = await Promise.all([
    db.select().from(runs).where(eq(runs.id, id.toLowerCase())),
    loadBatches(),
    loadSchedules(),
  ]);
  if (!run) notFound();
  const past = await loadPastRun(run.id, batches);

  const counting = batches.filter(countsInRun);
  const inRun = counting.filter((b) => b.runId === run.id);
  const photos = hasPhotos() ? await loadPhotos(inRun, (batchId) => batches.find((b) => b.id === batchId)) : new Map();
  const growing = inRun.filter((b) => isCurrent(b) && !isPutAway(b.stage));
  const done = inRun.filter((b) => !growing.includes(b));
  const free = counting.filter((b) => isCurrent(b) && !isPutAway(b.stage) && b.runId !== run.id);
  const canFlip = growing.filter((b) => flipCheck(b) === "flip");

  // The lights change for the whole room, so count what else is in veg there.
  const sameRooms = roomOptions.flatMap((room) => {
    const zones = new Set(room.tables.flatMap((t) => t.zones.map((z) => z.id)));
    const isHere = (b: Batch) => b.zoneId !== undefined && zones.has(b.zoneId);
    const inVeg = free.filter((b) => isHere(b) && b.stage === "Veg" && !b.isAutoflower && b.plantCount > 0);
    const mothers = inVeg.filter((b) => b.isMother).length;
    const batchIds = canFlip.filter(isHere).map((b) => b.id);
    return batchIds.length > 0 ? [{ room: room.name, count: inVeg.length - mothers, mothers, batchIds }] : [];
  });

  // An event from before a split is on the original, wherever that is, and every batch split from it
  // follows. So look in each batch's history, not at which batches are in the run.
  const followers = new Map<string, Batch[]>();
  for (const b of counting) {
    for (const e of b.history) followers.set(e.id, [...(followers.get(e.id) ?? []), b]);
  }
  const dates = stageEvents.flatMap((e): RunDateOption[] => {
    const type = RUN_DATE_STEPS.find((step) => step === e.type);
    const following = followers.get(e.eventId) ?? [];
    const outside = following.filter((b) => b.runId !== run.id).length;
    if (!type || e.isArchived || following.length === outside) return [];
    return [
      {
        eventId: e.eventId,
        batchId: e.batchId,
        type,
        occurredAt: e.occurredAt,
        isEstimated: e.isEstimated,
        name: e.name,
        label: e.label,
        zoneId: e.zoneId,
        followers: e.splitInto === undefined ? undefined : following.length,
        outside,
      },
    ];
  });

  const row = (b: Batch) => (
    <li key={b.id} className="py-2">
      <Link href={`/batches/${b.id}`} className={tapLinkClass}>
        {b.strainName} #{b.phenoNumber}
      </Link>{" "}
      <span className="text-sm text-zinc-500">{b.label}</span>
      <span className="flex flex-wrap items-center gap-x-2 text-sm text-zinc-600 dark:text-zinc-400">
        <StageDay stage={b.stage} startedAt={b.stageStartedAt} isEstimated={b.isStageStartEstimated} />
        <span>{plantCountLabel(b.plantCount)}</span>
        {b.isMother && <span className={tagClass}>Mother</span>}
        <span>{(b.zoneId && zoneNames.get(b.zoneId)) ?? "No zone yet"}</span>
      </span>
    </li>
  );

  return (
    <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
      <section className="flex flex-col gap-3">
        <h1 className="text-2xl font-semibold wrap-anywhere">{run.name}</h1>
        {isFinished(inRun) && <p className="text-sm">Finished: nothing is growing or drying any more.</p>}
        <RunSummary batches={inRun} />
        <SchedulePick
          runId={run.id}
          schedule={schedules.find((s) => s.id === run.scheduleId)}
          schedules={schedules.map(({ id, name }) => ({ id, name }))}
        />
        <RunActions
          runId={run.id}
          canFlip={canFlip.map(pick)}
          canAdd={free.filter((b) => !b.runId).map(pick)}
          inRun={inRun.map(pick)}
          inOtherRuns={free.filter((b) => b.runId).length}
          rooms={roomOptions}
          autoflowers={growing.filter((b) => flipCheck(b) === "autoflower").length}
          sameRooms={sameRooms}
        />
      </section>

      {growing.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">Batches</h2>
          <Link href={`/batches?run=${run.id}`} className={`${tapLinkClass} self-start`}>
            Move or harvest them on the Batches page
          </Link>
          {[...GROWING, undefined].map((stage) => {
            const inStage = growing.filter((b) => b.stage === stage).toSorted(byDaysInStage);
            if (inStage.length === 0) return null;
            return (
              <div key={stage ?? "none"}>
                <h3 className="text-sm font-medium">{stage ?? "No stage yet"}</h3>
                <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">{inStage.map(row)}</ul>
              </div>
            );
          })}
        </section>
      )}
      {done.length > 0 && (
        <details>
          <summary>Dried or archived ({done.length})</summary>
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">{done.map(row)}</ul>
        </details>
      )}

      {inRun.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">Dates</h2>
          <RunDates
            dates={dates}
            archivedCount={inRun.filter((b) => b.stage === "Archived").length}
            rooms={roomOptions}
          />
        </section>
      )}

      <RunYield batches={inRun} />
      <RunPhotos
        batches={inRun.map((b) => ({
          id: b.id,
          name: `${b.strainName} #${b.phenoNumber}`,
          label: b.label,
          events: b.history.map(({ type, occurredAt, isEstimated, notes }) => ({ type, occurredAt, isEstimated, notes })),
          photos: photos.get(b.id) ?? [],
        }))}
      />
      <LeftRun run={past} />
      <PastTasks run={past} />

      <EditRun id={run.id} name={run.name} isEmpty={inRun.length === 0} />
    </TestDatabaseProvider>
  );
}

export default function RunPage({ params }: PageProps<"/runs/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeAndBack href="/runs">Runs</HomeAndBack>
      <ReloadOnReturn />
      <Suspense fallback={<p className="text-zinc-500">Loading run…</p>}>
        <RunDetail params={params} />
      </Suspense>
    </main>
  );
}

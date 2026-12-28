import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { requirePageAccess } from "@/app/access/require-access";
import { loadBatches } from "@/app/batches/batch-data";
import { BatchLink, SplitParts } from "@/app/batches/batch-links";
import { isCurrent } from "@/app/batches/batch-status";
import { rootId } from "@/app/batches/follow-ups";
import { LogOnPlant } from "@/app/batches/log-event-form";
import { StageDay } from "@/app/batches/stage-day";
import { TestDatabaseProvider } from "@/app/batches/test-database";
import { timelineOf } from "@/app/batches/timeline";
import { TimelineList } from "@/app/batches/[id]/timeline-list";
import { databaseBadge } from "@/app/database-badge";
import { HomeLink } from "@/app/home-link";
import { TagsProvider } from "@/app/notes/tags-provider";
import { isId } from "@/app/notes/tag-checks";
import { loadTags } from "@/app/notes/tag-data";
import { loadPhotos } from "@/app/photos/photo-data";
import { hasPhotos } from "@/app/photos/storage";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { tapLinkClass } from "@/app/tap-size";
import { db } from "@/db";
import { eventPlants } from "@/db/schema";
import { MarkList, MarkPlant } from "../mark-form";
import { loadPlants } from "../plant-data";
import { PlacePlant } from "../plant-list";
import { plantName } from "../plants";
import { SpotGrid } from "../spot-grid";

async function PlantDetail({ params, searchParams }: PageProps<"/plants/[id]">) {
  const { id } = await params;
  // From a scanned code (T138).
  const opensForm = (await searchParams).log !== undefined;
  await connection();
  await requirePageAccess();
  if (!isId(id)) notFound();
  const [{ batches, zoneNames }, tags, about] = await Promise.all([
    loadBatches(),
    loadTags(),
    db.select({ eventId: eventPlants.eventId }).from(eventPlants).where(eq(eventPlants.plantId, id)),
  ]);
  const byId = new Map(batches.map((b) => [b.id, b]));
  const plants = await loadPlants((batchId) => byId.get(batchId));
  const plant = plants.find((p) => p.id === id.toLowerCase());
  const batch = plant && byId.get(plant.batchId);
  if (!plant || !batch) notFound();

  // What was logged about this plant, also once its date or text was fixed since.
  const replaces = new Map(batches.flatMap((b) => b.logged.map((e) => [e.id, e.replacesEventId])));
  const roots = new Set(about.map((e) => rootId(e.eventId, replaces)));
  const { items } = timelineOf(batch, (b) => byId.get(b), (z) => zoneNames.get(z), new Map(tags.map((t) => [t.id, t.name])));
  const own = items.filter((i) => !i.voided && roots.has(rootId(i.id, replaces)));
  // Taken on any batch it was in.
  const photos = hasPhotos()
    ? [...(await loadPhotos(batches, () => undefined)).values()].flat().filter((p) => p.plant?.id === plant.id)
    : [];
  const canLog = isCurrent(batch) && !plant.isGone;
  const isBack = { text: "It's still here", batchId: batch.id, isGone: false };
  const fixes = plant.isGone
    ? [isBack]
    : batch.splitInto
      ? [...batch.splitInto.map((part) => ({ text: `In ${part.label}`, batchId: part.id, isGone: false })), { text: "It's gone", batchId: batch.id, isGone: true }]
      : batch.splitFrom && isCurrent(batch)
        ? [{ text: `It's not in ${batch.label}`, batchId: batch.splitFrom.id, isGone: false }]
        : [];
  const inZone = plants.filter((p) => p.id !== plant.id && !p.isGone && batch.zoneId && byId.get(p.batchId)?.zoneId === batch.zoneId && isCurrent(byId.get(p.batchId)!));

  return (
    <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
      <TagsProvider value={tags}>
        <section className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">{plantName(plant.code)}</h1>
          <p>
            <Link href={`/phenos/${batch.phenoId}`} className={tapLinkClass}>{batch.strainName} #{batch.phenoNumber}</Link>
          </p>
          <p className="text-zinc-500">
            In <BatchLink id={batch.id} label={batch.label} />
            {!plant.isGone && !batch.splitInto && batch.plantCount > 1 && ` with ${batch.plantCount - 1} more`}
          </p>
          {plant.isGone && <p>This plant is gone.</p>}
          {batch.splitInto ? (
            <p>
              Its batch was split into <SplitParts parts={batch.splitInto} />.{!plant.isGone && " Where did this plant go?"}
            </p>
          ) : (
            <StageDay stage={batch.stage} startedAt={batch.stageStartedAt} isEstimated={batch.isStageStartEstimated} />
          )}
          {fixes.length > 0 && <PlacePlant plant={{ id: plant.id, batchId: plant.batchId, isGone: plant.isGone }} choices={fixes} />}
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{(batch.zoneId && zoneNames.get(batch.zoneId)) ?? "No zone yet"}</p>
        </section>

        {canLog && (
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-medium">Log on this plant</h2>
            <LogOnPlant batchId={batch.id} plantId={plant.id} opensForm={opensForm} />
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Moves, flips, waterings and harvests are for the whole batch{batch.plantCount > 1 && ` of ${batch.plantCount}`}. Log those on{" "}
              <BatchLink id={batch.id} label={batch.label} />.
            </p>
          </section>
        )}

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">Different from the rest</h2>
          {plant.marks.length > 0 ? <MarkList marks={plant.marks} /> : <p className="text-sm text-zinc-500">Nothing yet.</p>}
          {!plant.isGone && !batch.splitInto && <MarkPlant plantId={plant.id} batchId={batch.id} />}
        </section>

        {canLog && batch.zoneId && (
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-medium">Where it stands in the zone</h2>
            <SpotGrid plant={plant} zoneId={batch.zoneId} others={inZone.map(({ code, spot }) => ({ code, spot }))} />
          </section>
        )}

        {(own.length > 0 || photos.length > 0) && (
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-medium">Logged on this plant</h2>
            <TimelineList
              items={own}
              photos={photos}
              history={batch.history.map(({ type, occurredAt, isEstimated, notes }) => ({ type, occurredAt, isEstimated, notes }))}
            />
          </section>
        )}
      </TagsProvider>
    </TestDatabaseProvider>
  );
}

export default function PlantPage(props: PageProps<"/plants/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeLink />
      <ReloadOnReturn />
      <Suspense fallback={<p className="text-zinc-500">Loading plant…</p>}>
        <PlantDetail {...props} />
      </Suspense>
    </main>
  );
}

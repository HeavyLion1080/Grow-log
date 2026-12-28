import { requirePageAccess } from "@/app/access/require-access";
import { databaseBadge } from "@/app/database-badge";
import { HomeLink } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { startsFolded } from "./add-fold";
import { AddSection } from "./add-section";
import { getRoomOptions, loadBatches, loadStrains } from "./batch-data";
import { BatchForm } from "./batch-form";
import { cutsOf } from "./same-day-cuts";
import { isArchivedBatch, isCurrent } from "./batch-status";
import { BatchViewList } from "./batch-view-list";
import { AddExistingBatch } from "./existing-batch";
import { RememberListView } from "./list-link";
import { LogEvent } from "./log-event-form";
import { motherOptions } from "./mothers";
import { MoveBatch } from "./move-form";
import { phenoNumbering } from "./pop-numbers";
import { PopSeeds } from "./pop-seeds-form";
import { ProblemTags } from "./problem-tags";
import { SexTags } from "./sex-tags";
import { WeighedAsProvider } from "./weighed-as-default";
import { ZoneUseProvider } from "./zone-use-provider";
import { zoneUse } from "./zone-use";
import { loadSettings } from "../settings/load-settings";
import { SeveralForms } from "./several-forms";
import { SplitBatch } from "./split-form";
import { ageOf } from "./stage-lengths";
import { AutoflowerAge, RootedTag, StageDay } from "./stage-day";
import { tagClass } from "./tag-class";
import { TestDatabaseProvider } from "./test-database";
import { Unarchive } from "./unarchive-button";
import { UndoSplit } from "./undo-split-button";
import { VoidEvent } from "./void-event-form";
import { loadTags } from "../notes/tag-data";
import { TagsProvider } from "../notes/tags-provider";
import { tapLinkClass } from "../tap-size";
import { harvestableNow } from "./harvest";
import { HarvestExpected } from "./harvest-expected";
import { toHarvestBatch } from "./harvest-time";

type PageParams = Record<string, string | string[] | undefined>;

async function NewBatch({ searchParams }: { searchParams: Promise<PageParams> }) {
  await connection();
  await requirePageAccess();
  // A strain to pop seeds of, from "Make batches from this strain" on the Strains page (T180).
  const params = await searchParams;
  const { pop, cut } = params;
  const link = new URLSearchParams(
    Object.entries(params).flatMap(([name, value]) => (typeof value === "string" ? [[name, value]] : [])),
  );

  const [{ allStrains, allPhenos, sownPhenos, options }, roomOptions, loaded] = await Promise.all([
    loadStrains(),
    getRoomOptions(),
    loadBatches(),
  ]);
  // Current clone batches, for Add batch's line about ones cut the same day (T181).
  const cuts = cutsOf(loaded.batches, (id) => loaded.zoneNames.get(id));

  // What clones can have been cut from (T63).
  const mothers = motherOptions(loaded.batches);

  const isTestDatabase = databaseBadge(process.env) === "dev";
  const use = zoneUse(loaded.batches);

  // Popping seeds makes its own phenos, so any strain will do.
  const popSeeds = allStrains.length > 0 && roomOptions.length > 0 && (
    <PopSeeds
      strains={allStrains.map(({ id, name, breeder, nicknames, isAutoflower, origin }) => ({
        id,
        name,
        breeder,
        nicknames,
        isAutoflower,
        numbering: phenoNumbering(
          origin,
          allPhenos.filter((p) => p.strainId === id),
          sownPhenos,
        ),
      }))}
      rooms={roomOptions}
      startStrainId={typeof pop === "string" ? pop : undefined}
    />
  );

  if (allPhenos.length === 0 || roomOptions.length === 0) {
    return (
      <div className="flex w-full flex-col gap-1 text-zinc-500">
        <TestDatabaseProvider isOn={isTestDatabase}>
          <ZoneUseProvider value={use}>{popSeeds}</ZoneUseProvider>
        </TestDatabaseProvider>
        {pop && roomOptions.length === 0 && (
          <p>To pop seeds of the strain you just added, add a room first.</p>
        )}
        {cut && roomOptions.length === 0 && (
          <p>To log clones of the cut you just added, add a room first.</p>
        )}
        <p>Before you can add a batch:</p>
        {allPhenos.length === 0 && (
          <Link href="/strains" className={tapLinkClass}>
            {/* Seeds can be popped already, so this is only about cuts (T180). */}
            {popSeeds ? "To add clones, add a strain with a pheno" : "Add a strain with at least one pheno"}
          </Link>
        )}
        {roomOptions.length === 0 && (
          <Link href="/rooms" className={tapLinkClass}>
            {loaded.roomOptions.length > 0 ? "Bring back a hidden room" : "Add a room with at least one zone"}
          </Link>
        )}
      </div>
    );
  }

  return (
    <TestDatabaseProvider isOn={isTestDatabase}>
      <ZoneUseProvider value={use}>
        <AddSection isFolded={startsFolded(link.toString())}>
          <div className="flex flex-col gap-4">
            {popSeeds}
            <AddExistingBatch strains={options} rooms={roomOptions} mothers={mothers} />
            <BatchForm strains={options} rooms={roomOptions} cuts={cuts} mothers={mothers} />
          </div>
        </AddSection>
      </ZoneUseProvider>
    </TestDatabaseProvider>
  );
}

type LoadedBatch = Awaited<ReturnType<typeof loadBatches>>["batches"][number];

const phenoRef = ({
  label,
  strainId,
  strainName,
  breeder,
  nicknames,
  phenoId,
  phenoNumber,
  isKeeper,
  phenoStatus,
  isLetGo,
}: LoadedBatch) => ({
  isKeeper,
  phenoStatus,
  isLetGo,
  label,
  strainId,
  strainName,
  breeder,
  nicknames,
  phenoId,
  phenoNumber,
});

async function BatchList() {
  await connection();
  await requirePageAccess();

  const [{ batches, roomOptions, zoneNames, stageEvents, moveEvents, sharedNotes }, settings, tags] = await Promise.all([
    loadBatches(),
    loadSettings(),
    loadTags(),
  ]);
  // Batches made by a split that was undone don't count.
  const split = batches.filter((b) => !b.isSplitUndone && b.splitInto);
  const current = batches.filter(isCurrent);
  const archived = batches.filter(isArchivedBatch);

  // For Move several, Harvest several and Note several, which only list what the page's filters show.
  const rows = current.map((b) => ({
    ...phenoRef(b),
    id: b.id,
    stage: b.stage,
    stageStartedAt: b.stageStartedAt,
    isStageStartEstimated: b.isStageStartEstimated,
    isMother: b.isMother,
    plantCount: b.plantCount,
    zoneId: b.zoneId,
  }));
  const others = [...split, ...archived].map(phenoRef);

  // What each batch shows. BatchViewList puts them in order.
  const currentCard = (b: LoadedBatch) => (
    <>
      <div className="flex items-baseline gap-2">
        <Link href={`/batches/${b.id}`} className={`${tapLinkClass} font-medium`}>
          {b.strainName} #{b.phenoNumber}
        </Link>
        <span className="text-sm text-zinc-500">{b.label}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 text-sm">
        <StageDay
          stage={b.stage}
          startedAt={b.stageStartedAt}
          isEstimated={b.isStageStartEstimated}
        />
        {b.isRooted && <RootedTag rooted={b.rooted} isMother={b.isMother} />}
        {b.isMother && <span className={tagClass}>Mother</span>}
        <SexTags sex={b.sex} herm={b.herm} />
        <ProblemTags items={b.openItems} stage={b.stage} />
      </div>
      {b.sown && (
        <AutoflowerAge sownAt={b.sown.occurredAt} isEstimated={b.sown.isEstimated} />
      )}
      <HarvestExpected batch={toHarvestBatch(b)} />
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {b.plantCount} {b.plantCount === 1 ? "plant" : "plants"} ·{" "}
        {(b.zoneId && zoneNames.get(b.zoneId)) ?? "No zone yet"}
      </p>
      {b.splitFrom && <p className="text-sm text-zinc-500">Split from {b.splitFrom.label}</p>}
      <div className="flex flex-wrap items-start gap-x-2">
        <MoveBatch batchId={b.id} rooms={roomOptions} harvestable={harvestableNow(b)} />
        <LogEvent
          batchId={b.id}
          isClone={b.isClone}
          isMother={b.isMother}
          isAutoflower={b.isAutoflower}
          plantCount={b.plantCount}
          canSprout={b.canSprout}
          canShowPistils={b.canShowPistils}
          hasFlowered={b.hasFlowered}
          popUnsprouted={b.popUnsprouted}
          stage={b.stage}
        />
        {b.plantCount >= 2 && !b.isHarvested && (
          <SplitBatch
            batchId={b.id}
            label={b.label}
            plantCount={b.plantCount}
            stage={b.stage}
            zoneId={b.zoneId}
            takenLabels={b.takenLabels}
            rooms={roomOptions}
          />
        )}
        <VoidEvent
          batchId={b.id}
          events={b.voidChoices}
          stageStart={b.stageStart}
          pop={b.pop}
          stageEvents={stageEvents}
          moveEvents={moveEvents}
          sharedNotes={sharedNotes}
          rooms={roomOptions}
          splitFrom={b.splitFrom}
        />
      </div>
    </>
  );

  const splitCard = (b: LoadedBatch) => (
    <>
      <div className="flex items-baseline gap-2">
        <Link href={`/batches/${b.id}`} className={`${tapLinkClass} font-medium`}>
          {b.strainName} #{b.phenoNumber}
        </Link>
        <span className="text-sm text-zinc-500">{b.label}</span>
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Split into{" "}
        {b.splitInto?.map((n) => `${n.label} (${n.startingPlantCount})`).join(", ")}
      </p>
      <div className="flex flex-wrap items-start gap-x-2">
        <UndoSplit batchId={b.id} splitInto={b.splitInto?.map((n) => n.label)} />
        <VoidEvent
          batchId={b.id}
          events={b.voidChoices}
          stageEvents={stageEvents}
          moveEvents={moveEvents}
          sharedNotes={sharedNotes}
          rooms={roomOptions}
          isSplit
          splitFrom={b.splitFrom}
        />
      </div>
    </>
  );

  const archivedCard = (b: LoadedBatch) => (
    <>
      <div className="flex items-baseline gap-2">
        <Link href={`/batches/${b.id}`} className={`${tapLinkClass} font-medium`}>
          {b.strainName} #{b.phenoNumber}
        </Link>
        <span className="text-sm text-zinc-500">{b.label}</span>
      </div>
      {(b.sex || b.herm) && (
        <div className="mt-1 flex flex-wrap gap-x-2 text-sm">
          <SexTags sex={b.sex} herm={b.herm} />
        </div>
      )}
      <Unarchive batchId={b.id} />
    </>
  );

  return (
    <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
      <TagsProvider value={tags}>
        <WeighedAsProvider value={settings.weighedAs}>
          <ZoneUseProvider value={zoneUse(batches)}>
            <RememberListView>
              {/* Harvest several not only while something is in flower: it shows what was saved after the last harvest. */}
              <SeveralForms
                batches={rows}
                others={others}
                rooms={roomOptions}
                showMove={current.length >= 2}
                showHarvest={current.length > 0}
                showNote={current.length >= 2}
              />
              <div className="flex w-full flex-col gap-4">
                {current.length + split.length + archived.length === 0 ? (
                  <p className="text-zinc-500">No current batches.</p>
                ) : (
                  <BatchViewList
                    batches={current.map((b) => ({
                      ...phenoRef(b),
                      id: b.id,
                      stage: b.stage,
                      stageStartedAt: b.stageStartedAt,
                      isMother: b.isMother,
                      zoneId: b.zoneId,
                      plantCount: b.plantCount,
                      age: ageOf(b.history),
                      rootedAt: b.rooted?.occurredAt,
                      showsAge: b.sown !== undefined,
                      card: currentCard(b),
                    }))}
                    split={split.map((b) => ({ ...phenoRef(b), id: b.id, card: splitCard(b) }))}
                    archived={archived.map((b) => ({ ...phenoRef(b), id: b.id, card: archivedCard(b) }))}
                    rooms={roomOptions}
                  />
                )}
              </div>
            </RememberListView>
          </ZoneUseProvider>
        </WeighedAsProvider>
      </TagsProvider>
    </TestDatabaseProvider>
  );
}

export default function BatchesPage({
  searchParams,
}: {
  searchParams: Promise<PageParams>;
}) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-4 p-6">
      <HomeLink />
      {/* E.g. a batch moved on another phone (T167). */}
      <ReloadOnReturn />
      <h1 className="text-2xl font-semibold">Batches</h1>
      {/* The add, Move several and Harvest several buttons share a row, so the first batch is on
          screen when the page opens from a room (T208). Anything opened takes the whole width. */}
      <div className="flex flex-wrap items-start gap-x-2 gap-y-4">
        <Suspense fallback={<p className="w-full text-zinc-500">Loading form…</p>}>
          <NewBatch searchParams={searchParams} />
        </Suspense>
        <Suspense fallback={<p className="w-full text-zinc-500">Loading batches…</p>}>
          <BatchList />
        </Suspense>
      </div>
    </main>
  );
}

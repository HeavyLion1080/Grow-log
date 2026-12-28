import { loadBreeding } from "../breeding/breeding-data";
import { lotName, lotStats, pollenFromOf } from "../breeding/crosses";
import { requirePageAccess } from "@/app/access/require-access";
import { databaseBadge } from "@/app/database-badge";
import { HomeLink } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { loadHunts } from "../hunts/hunt-data";
import { BatchForms } from "./batch-forms";
import { harvestRoomFor } from "./batch-menu";
import { getRoomOptions, loadBatches, loadStrains } from "./batch-data";
import { cutsOf } from "./same-day-cuts";
import { isArchivedBatch, isCurrent } from "./batch-status";
import { BatchViewList } from "./batch-view-list";
import { RememberListView } from "./list-link";
import { loadRecipes } from "../recipes/recipe-data";
import { LogEvent } from "./log-event-form";
import { motherOptions } from "./mothers";
import { MoveBatch } from "./move-form";
import { phenoNumbering } from "./pop-numbers";
import { ProblemTags } from "./problem-tags";
import { SexTags } from "./sex-tags";
import { ScoreWordsProvider } from "./score-words";
import { WeighedAsProvider } from "./weighed-as-default";
import { ZoneUseProvider } from "./zone-use-provider";
import { zoneUse } from "./zone-use";
import { loadSettings } from "../settings/load-settings";
import { SplitBatch } from "./split-form";
import { ageOf } from "./stage-lengths";
import { AutoflowerAge, RootedTag, StageDay } from "./stage-day";
import { tagClass } from "./tag-class";
import { TestDatabaseProvider } from "./test-database";
import { Unarchive } from "./unarchive-button";
import { UndoSplit } from "./undo-split-button";
import { undoSplitRuns } from "../runs/run-checks";
import { VoidEvent } from "./void-event-form";
import { loadTags } from "../notes/tag-data";
import { TagsProvider } from "../notes/tags-provider";
import { tapLinkClass } from "../tap-size";
import { harvestableNow } from "./harvest";
import { taggedBatches } from "../plants/tagged-batches";
import { loadSprays } from "../programs/spray-data";
import { SprayProvider } from "../programs/spray-views";
import { TaggedProvider } from "../plants/tagged-question";
import { pollenMarks } from "./pollen";
import { HarvestExpected } from "./harvest-expected";
import { toHarvestBatch } from "./harvest-time";

type PageParams = Record<string, string | string[] | undefined>;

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
  sex,
  herm,
  runId,
  runName,
}: LoadedBatch) => ({
  isKeeper,
  phenoStatus,
  isLetGo,
  sex,
  herm,
  runId,
  runName,
  label,
  strainId,
  strainName,
  breeder,
  nicknames,
  phenoId,
  phenoNumber,
});

async function Batches({ searchParams }: { searchParams: Promise<PageParams> }) {
  await connection();
  await requirePageAccess();
  const { pop, cut } = await searchParams;

  const [
    { batches, roomOptions, zoneNames, stageEvents, moveEvents, sharedNotes },
    { allStrains, allPhenos, sownPhenos, options },
    addRooms,
    settings,
    tags,
    recipes,
    hunts,
  ] = await Promise.all([loadBatches(), loadStrains(), getRoomOptions(), loadSettings(), loadTags(), loadRecipes(), loadHunts()]);
  // Batches made by a split that was undone don't count.
  const split = batches.filter((b) => !b.isSplitUndone && b.splitInto);
  const current = batches.filter(isCurrent);
  const sprayed = await loadSprays(current, batches);
  const archived = batches.filter(isArchivedBatch);

  const { lots, seedlings, crossById, phenoById } = await loadBreeding(batches);
  const popStrains = allStrains.map(({ id, name, breeder, nicknames, isAutoflower, origin }) => ({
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
    lots: lots.flatMap((l) => {
      const { left } = lotStats(l, seedlings(l.id));
      if (l.strainId !== id || left === 0) return [];
      const cross = l.crossId ? crossById(l.crossId) : undefined;
      return [{ id: l.id, name: lotName(l, left), isFeminized: cross ? pollenFromOf(cross, phenoById) === "female" : l.isFeminized === true }];
    }),
  }));
  const canPop = allStrains.length > 0 && addRooms.length > 0;
  const needs = (allPhenos.length === 0 || addRooms.length === 0) && (
    <div className="flex w-full flex-col gap-1 text-zinc-500">
      {pop && addRooms.length === 0 && <p>To pop seeds of the strain you just added, add a room first.</p>}
      {cut && addRooms.length === 0 && <p>To log clones of the cut you just added, add a room first.</p>}
      <p>Before you can add a batch:</p>
      {allPhenos.length === 0 && (
        <Link href="/strains" className={tapLinkClass}>
          {/* Seeds can be popped already, so this is only about cuts (T180). */}
          {canPop ? "To add clones, add a strain with a pheno" : "Add a strain with at least one pheno"}
        </Link>
      )}
      {addRooms.length === 0 && (
        <Link href="/rooms" className={tapLinkClass}>
          {roomOptions.length > 0 ? "Bring back a hidden room" : "Add a room with at least one zone"}
        </Link>
      )}
    </div>
  );
  const isEmpty = current.length + split.length + archived.length === 0;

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
    // For "Same as last time" (T285).
    lastWatered: b.lastWatered && { occurredAt: b.lastWatered.occurredAt, watering: b.lastWatered.watering, isOwn: b.lastWatered.isOwn },
    earlierWatered: b.earlierWatered,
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
        <MoveBatch
          batchId={b.id}
          batch={{ strainName: b.strainName, phenoNumber: b.phenoNumber, label: b.label, ...pollenMarks(b) }}
          rooms={roomOptions}
          harvestable={harvestableNow(b)}
          offersSeveral={current.length >= 2}
        />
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
          harvestRoomId={harvestRoomFor(b, current, roomOptions)}
        />
        {b.plantCount >= 2 && !b.isHarvested && (
          <SplitBatch
            batchId={b.id}
            batch={{ strainName: b.strainName, phenoNumber: b.phenoNumber, label: b.label, ...pollenMarks(b) }}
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
          recipes={recipes}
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
        <SexTags sex={b.sex} herm={b.herm} />
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Split into{" "}
        {b.splitInto?.map((n) => `${n.label} (${n.startingPlantCount})`).join(", ")}
      </p>
      <div className="flex flex-wrap items-start gap-x-2">
        <UndoSplit batchId={b.id} splitInto={b.splitInto?.map((n) => n.label)} runs={undoSplitRuns(b, b.splitInto ?? [])} />
        <VoidEvent
          batchId={b.id}
          events={b.voidChoices}
          stageEvents={stageEvents}
          moveEvents={moveEvents}
          sharedNotes={sharedNotes}
          recipes={recipes}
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
        <ScoreWordsProvider own={settings.scoreWords}>
          <ZoneUseProvider value={zoneUse(batches)}>
          <SprayProvider sprayed={sprayed}>
          <TaggedProvider batches={taggedBatches(current)}>
            <RememberListView>
              <BatchForms
                popStrains={popStrains}
                strains={options}
                hasPheno={allPhenos.length > 0}
                addRooms={addRooms}
                // Current clone batches, for Add batch's line about ones cut the same day (T181).
                cuts={cutsOf(batches, (id) => zoneNames.get(id))}
                // What clones can have been cut from (T63).
                mothers={motherOptions(batches)}
                hunts={hunts.map(({ id, name }) => ({ id, name }))}
                batches={rows}
                others={others}
                rooms={roomOptions}
                recipes={recipes}
                needs={needs}
                isEmpty={isEmpty}
              >
                {isEmpty ? (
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
                      harvest: b.flowerTime && toHarvestBatch(b),
                      showsAge: b.sown !== undefined,
                      card: currentCard(b),
                    }))}
                    split={split.map((b) => ({ ...phenoRef(b), id: b.id, card: splitCard(b) }))}
                    archived={archived.map((b) => ({ ...phenoRef(b), id: b.id, card: archivedCard(b) }))}
                    rooms={roomOptions}
                  />
                )}
              </BatchForms>
            </RememberListView>
          </TaggedProvider>
          </SprayProvider>
          </ZoneUseProvider>
        </ScoreWordsProvider>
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
      {/* The heading comes with its menu, which needs the batches (BatchForms). */}
      <Suspense
        fallback={
          <>
            <h1 className="text-2xl font-semibold">Batches</h1>
            <p className="text-zinc-500">Loading batches…</p>
          </>
        }
      >
        <Batches searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

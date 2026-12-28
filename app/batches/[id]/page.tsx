import { isExtract } from "../extracts";
import { Extracts } from "./extracts";
import { requirePageAccess } from "@/app/access/require-access";
import { databaseBadge } from "@/app/database-badge";
import { HomeAndBack } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { tapLinkClass } from "@/app/tap-size";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { loadHunts } from "../../hunts/hunt-data";
import { loadBatches, loadStrains } from "../batch-data";
import { BackToBatches } from "../list-link";
import { BatchLink, SplitParts } from "../batch-links";
import { archivedFixChoices, isArchivedBatch, isCurrent, isStart } from "../batch-status";
import { stillMatters } from "../follow-ups";
import { EditBatch } from "../edit-batch-form";
import { countedFrom } from "../guess-preview";
import { AddNote, LogEvent, CollectPollen, LogWeight } from "../log-event-form";
import { MoveBatch } from "../move-form";
import { SplitBatch } from "../split-form";
import { AutoflowerAge, RootedTag, StageDay } from "../stage-day";
import { tagClass } from "../tag-class";
import { timelineOf } from "../timeline";
import { TestDatabaseProvider } from "../test-database";
import { Unarchive } from "../unarchive-button";
import { UndoSplit } from "../undo-split-button";
import { undoSplitRuns } from "../../runs/run-checks";
import { loadBreeding } from "../../breeding/breeding-data";
import { BreedingProvider } from "../../breeding/breeding-provider";
import { Since } from "../../breeding/since";
import { VoidEvent } from "../void-event-form";
import { DayCounts } from "./day-counts";
import { Heights } from "./heights";
import { OpenItems } from "./open-items";
import { DryHints } from "./dry-hints";
import { Jars } from "./jars";
import { RoomConditions } from "./room-conditions";
import { batchConditions } from "../../rooms/reading-data";
import { TimelineList } from "./timeline-list";
import { ScoreWordsProvider } from "../score-words";
import { WeighedAsProvider } from "../weighed-as-default";
import { loadSettings } from "../../settings/load-settings";
import { MovePop } from "../move-pop-form";
import { EditPhenoSex } from "../../strains/edit-pheno-sex-form";
import { pollenMarks } from "../pollen";
import { SexTags } from "../sex-tags";
import { LastWatered } from "../water-buttons";
import { canWater } from "../watering";
import { ZoneUseProvider } from "../zone-use-provider";
import { zoneUse } from "../zone-use";
import { loadTags } from "../../notes/tag-data";
import { loadRecipes } from "../../recipes/recipe-data";
import { TagsProvider } from "../../notes/tags-provider";
import { SmokeReviews } from "./smoke-reviews";
import { RunoffGraph } from "./runoff-graph";
import { WeightList } from "./weight-list";
import { motherOptions } from "../mothers";
import { harvestRoomFor } from "../batch-menu";
import { CutFrom, MotherInfo } from "./mother-info";
import { harvestableNow } from "../harvest";
import { HarvestExpected } from "../harvest-expected";
import { toHarvestBatch } from "../harvest-time";
import { timeText } from "../../strains/flower-time";
import { loadPastRun, pastBatch } from "../../today/load-past";
import { AddPhotos } from "../../photos/add-photos";
import { EVENT_NAMES } from "../event-names";
import { rootId } from "../follow-ups";
import { loadPhotos } from "../../photos/photo-data";
import { hasPhotos } from "../../photos/storage";
import { loadSprays } from "../../programs/spray-data";
import { SprayList, SprayProvider } from "../../programs/spray-views";
import { TaggedProvider, TaggedQuestion } from "../../plants/tagged-question";
import { taggedBatches } from "../../plants/tagged-batches";
import { PlantList } from "../../plants/plant-list";
import { loadPlants, loadPlantsOnEvents } from "../../plants/plant-data";
import { batchPlants } from "../../plants/plants";
import { PastTasks } from "../../today/past-list";

async function BatchDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection();
  await requirePageAccess();

  const [{ batches, roomOptions, zoneNames, stageEvents, moveEvents, sharedNotes }, strains, settings, tags, recipes, hunts] = await Promise.all([
    loadBatches(),
    loadStrains(),
    loadSettings(),
    loadTags(),
    loadRecipes(),
    loadHunts(),
  ]);
  const batchesById = new Map(batches.map((b) => [b.id, b]));
  const batch = batchesById.get(id.toLowerCase());
  if (!batch) notFound();
  const [sprayed, breeding] = await Promise.all([loadSprays([batch], batches), loadBreeding(batches)]);
  const inHunts = hunts.filter((h) => h.batchIds.has(batch.id));

  const title = (
    <div>
      <h1 className="text-2xl font-semibold">
        {batch.strainName} #{batch.phenoNumber}
      </h1>
      <p className="text-zinc-500">{batch.label}</p>
      <p className="text-sm">
        <Link href={`/phenos/${batch.phenoId}`} className={tapLinkClass}>
          Everything on this pheno
        </Link>
      </p>
    </div>
  );

  if (batch.isSplitUndone) {
    return (
      <>
        {title}
        <p>
          The split that made this batch was undone, so it no longer counts.
          {batch.splitFrom && (
            <>
              {" "}
              Its plants are back on <BatchLink {...batch.splitFrom} />.
            </>
          )}
        </p>
      </>
    );
  }

  // What it was cut from, and what was cut from it (T63). A link between two phenos doesn't show.
  const isSamePlant = (b: (typeof batches)[number]) => b.phenoId === batch.phenoId && !b.isSplitUndone;
  const mother = batches.find((b) => b.id === batch.motherBatchId && isSamePlant(b));
  const asDay = ({ type, occurredAt, isEstimated, notes }: (typeof batch.history)[number]) => ({ type, occurredAt, isEstimated, notes });
  // A mother that was split off also has the clones cut before the split.
  const originalIds: string[] = [];
  for (let b = batch; batch.isMother && b.splitFrom; b = batchesById.get(b.splitFrom.id)!) originalIds.push(b.splitFrom.id);
  const started = (all: typeof batches) => all.map((b) => ({
      id: b.id,
      label: b.label,
      plants: b.startingPlantCount,
      start: asDay(b.history.find((e) => isStart(e.type))!),
      isBeforeSplit: b.motherBatchId !== batch.id,
    }))
    .toSorted((a, b) => b.start.occurredAt.getTime() - a.start.occurredAt.getTime());
  const firsts = batches.filter((b) => b.id === b.firstBatchId && isSamePlant(b));
  const clones = started(firsts.filter((b) => b.motherBatchId && [batch.id, ...originalIds].includes(b.motherBatchId)));
  // Clones of the same plant that don't say yet what they were cut from (T272).
  const unlinked = batch.isMother ? started(firsts.filter((b) => !b.motherBatchId && b.id !== batch.firstBatchId && b.history.some((e) => e.type === "cloned"))) : [];

  const { items, lossesOn } = timelineOf(
    batch,
    (otherId) => batchesById.get(otherId),
    (zoneId) => zoneNames.get(zoneId),
    new Map(tags.map((t) => [t.id, t.name])),
  );
  const flowerFrom = batch.stageStart && countedFrom(batch.stageStart.type);
  const conditionHistory = batch.history.map(({ type, occurredAt, isEstimated, zoneId, notes }) => ({
    type,
    occurredAt,
    isEstimated,
    zoneId,
    notes,
  }));
  const smokeEvents = batch.history
    .filter((e) => e.type === "smoke_review" || e.type === "dry_done")
    .map(({ id, type, occurredAt, isEstimated, notes, detail, review, reviewer }) => ({
      id, type, occurredAt, isEstimated, notes, detail, review, reviewer,
    }));
  const [plantOf, plants, conditions, photos] = await Promise.all([
    // From before a split too.
    loadPlantsOnEvents(batches.flatMap((b) => b.logged)),
    loadPlants((otherId) => batchesById.get(otherId)),
    batchConditions(conditionHistory, roomOptions),
    hasPhotos()
      ? loadPhotos([batch], (otherId) => batchesById.get(otherId)).then((all) => all.get(batch.id))
      : undefined,
  ]);
  const dayEvents = batch.history.map(asDay);
  const replaces = new Map(batch.logged.map((e) => [e.id, e.replacesEventId]));
  const savedAt = new Map(batch.logged.map((e) => [e.id, e.createdAt]));
  const about = photos
    ? items.flatMap((i) => (i.voided || i.loggedOn ? [] : [{
        id: rootId(i.id, replaces), eventId: i.id, text: i.title ?? i.task?.name ?? EVENT_NAMES[i.type], occurredAt: i.occurredAt, isProblem: i.type === "problem",
      }]))
    : [];
  // A split original isn't in the run's lists any more, only the batches it was split into.
  const isInRun = batch.runId && !batch.splitInto;
  const past = isInRun
    ? await loadPastRun(batch.runId!, batches)
    : { id: "", tasks: [], checks: [], batches: [pastBatch(batch, new Date())] };

  return (
    <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
      <TagsProvider value={tags}>
        <WeighedAsProvider value={settings.weighedAs}>
        <ScoreWordsProvider own={settings.scoreWords}>
          <ZoneUseProvider value={zoneUse(batches)}>
          <SprayProvider sprayed={sprayed}>
          <BreedingProvider value={{ phenoId: batch.phenoId, sex: batch.sex, phenos: breeding.phenos.map(({ id, name, sex }) => ({ id, name, sex })), pollen: breeding.pollen }}>
          <TaggedProvider batches={taggedBatches([batch])}>
            <section className="flex flex-col gap-1">
              {title}
              {batch.splitInto ? (
                <p>
                  Split into <SplitParts parts={batch.splitInto} />
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <StageDay
                      stage={batch.stage}
                      startedAt={batch.stageStartedAt}
                      isEstimated={batch.isStageStartEstimated}
                    />
                    {batch.isRooted && <RootedTag rooted={batch.rooted} isMother={batch.isMother} />}
                    {batch.isMother && <span className={tagClass}>Mother</span>}
                    <SexTags sex={batch.sex} herm={batch.herm} />
                  </div>
                  {flowerFrom && (
                    <p className="text-sm text-zinc-600 first-letter:uppercase dark:text-zinc-400">
                      {flowerFrom}
                    </p>
                  )}
                  {batch.sown && (
                    <AutoflowerAge sownAt={batch.sown.occurredAt} isEstimated={batch.sown.isEstimated} />
                  )}
                  <HarvestExpected
                    batch={toHarvestBatch(batch)}
                    note={batch.flowerTime && `${batch.isOwnFlowerTime ? "This pheno is" : "The strain is"} ready on ${timeText(batch.flowerTime)}`}
                  />
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    {batch.plantCount} {batch.plantCount === 1 ? "plant" : "plants"} ·{" "}
                    {(batch.zoneId && zoneNames.get(batch.zoneId)) ?? "No zone yet"}
                  </p>
                  {batch.pollinated && (
                    <p className="text-sm">
                      <span className={tagClass}>Seeded</span>{" "}
                      {batch.pollinated.crossId ? (
                        <Link href={`/breeding/${batch.pollinated.crossId}`} className={tapLinkClass}>
                          <Since what="Pollinated" at={batch.pollinated.at} isEstimated={batch.pollinated.isEstimated} />
                        </Link>
                      ) : (
                        <Since what="Pollinated" at={batch.pollinated.at} isEstimated={batch.pollinated.isEstimated} />
                      )}
                    </p>
                  )}
                  {canWater(batch) && <LastWatered watered={batch.lastWatered} isFull />}
                </>
              )}
              {batch.runId && (
                <p className="text-sm text-zinc-500">
                  Run:{" "}
                  <Link href={`/runs/${batch.runId}`} className={tapLinkClass}>
                    {batch.runName}
                  </Link>
                </p>
              )}
              {inHunts.length > 0 && (
                <p className="flex flex-wrap items-center gap-x-3 text-sm text-zinc-500">
                  {inHunts.length === 1 ? "Hunt:" : "Hunts:"}
                  {inHunts.map((h) => (
                    <Link key={h.id} href={`/hunts/${h.id}`} className={tapLinkClass}>
                      {h.name}
                      {h.controlIds.has(batch.id) && " (control)"}
                    </Link>
                  ))}
                </p>
              )}
              {batch.splitFrom && (
                <p className="text-sm text-zinc-500">
                  Split from <BatchLink {...batch.splitFrom} />
                </p>
              )}
              {mother && (
                <CutFrom
                  mother={{ id: mother.id, label: mother.label }}
                  history={(mother.isMother ? mother.history : []).filter((e) => e.type === "mother_start").map(asDay)}
                  start={asDay(batch.history.find((e) => isStart(e.type))!)}
                />
              )}
              <div className="flex flex-wrap items-start gap-x-2">
                {isCurrent(batch) && (
                  <>
                    <MoveBatch
                      batchId={batch.id}
                      batch={{ strainName: batch.strainName, phenoNumber: batch.phenoNumber, label: batch.label, ...pollenMarks(batch) }}
                      rooms={roomOptions}
                      harvestable={harvestableNow(batch)}
                      offersSeveral={batches.some((b) => b.id !== batch.id && isCurrent(b))}
                    />
                    <LogEvent
                      batchId={batch.id}
                      isClone={batch.isClone}
                      isMother={batch.isMother}
                      isAutoflower={batch.isAutoflower}
                      plantCount={batch.plantCount}
                      canSprout={batch.canSprout}
                      canShowPistils={batch.canShowPistils}
                      hasFlowered={batch.hasFlowered}
                      popUnsprouted={batch.popUnsprouted}
                      stage={batch.stage}
                      harvestRoomId={harvestRoomFor(batch, batches.filter(isCurrent), roomOptions)}
                    />
                    {/* A shortcut to Log event's note, since notes are logged most. */}
                    <AddNote batchId={batch.id} />
                    {photos && <AddPhotos batchId={batch.id} events={dayEvents} about={about} />}
                    {batch.plantCount >= 2 && !batch.isHarvested && (
                      <SplitBatch
                        batchId={batch.id}
                        batch={{ strainName: batch.strainName, phenoNumber: batch.phenoNumber, label: batch.label, ...pollenMarks(batch) }}
                        label={batch.label}
                        plantCount={batch.plantCount}
                        stage={batch.stage}
                        zoneId={batch.zoneId}
                        takenLabels={batch.takenLabels}
                        rooms={roomOptions}
                      />
                    )}
                  </>
                )}
                {isArchivedBatch(batch) && (
                  <>
                    <Unarchive batchId={batch.id} />
                    {/* E.g. how the cure went, without unarchiving (T155). */}
                    <AddNote batchId={batch.id} />
                    {photos && <AddPhotos batchId={batch.id} events={dayEvents} about={about} />}
                    {/* The trim and the cure often end after it's archived (T81). */}
                    {batch.isHarvested && <LogWeight batchId={batch.id} />}
                    {batch.sex === "male" && <CollectPollen batchId={batch.id} />}
                    {/* Its notes and weights only, e.g. a cure note or a forgotten tare, without unarchiving (T158, T162). */}
                    {archivedFixChoices(batch.voidChoices).length > 0 && (
                      <VoidEvent
                        batchId={batch.id}
                        events={archivedFixChoices(batch.voidChoices)}
                        stageEvents={stageEvents}
                        sharedNotes={sharedNotes}
                        recipes={recipes}
                        rooms={roomOptions}
                        splitFrom={batch.splitFrom}
                        isArchived
                      />
                    )}
                  </>
                )}
                {batch.splitInto && (
                  <UndoSplit batchId={batch.id} splitInto={batch.splitInto.map((n) => n.label)} runs={undoSplitRuns(batch, batch.splitInto)} />
                )}
                {/* Not isCurrent: split originals keep "Fix a mistake" too. */}
                {batch.stage !== "Archived" && (
                  <VoidEvent
                    batchId={batch.id}
                    events={batch.voidChoices}
                    stageStart={batch.splitInto ? undefined : batch.stageStart}
                    pop={batch.pop}
                    stageEvents={stageEvents}
                    moveEvents={moveEvents}
                    sharedNotes={sharedNotes}
                    recipes={recipes}
                    rooms={roomOptions}
                    isSplit={batch.splitInto !== undefined}
                    splitFrom={batch.splitFrom}
                  />
                )}
                {/* Archived batches too: archiving one again would change its archive date. */}
                <EditBatch
                  batch={{
                    id: batch.id,
                    strainId: batch.strainId,
                    phenoId: batch.phenoId,
                    label: batch.label,
                    startingPlantCount: batch.startingPlantCount,
                    isMother: batch.isMother,
                    isSplit: batch.splitInto !== undefined,
                    isClone: batch.isClone,
                    motherBatchId: batch.motherBatchId,
                    lost: batch.history.reduce((sum, e) => sum + (e.lossCount ?? 0), 0),
                  }}
                  strains={strains.options}
                  mothers={motherOptions(
                    batches.filter((b) => b.phenoId === batch.phenoId && b.firstBatchId !== batch.firstBatchId),
                  )}
                />
                {/* Also from a clone or a split batch, since they're the same plant. */}
                {strains.allStrains.length > 1 && (
                  <MovePop
                    batchId={batch.id}
                    strainId={batch.strainId}
                    strainName={batch.strainName}
                    phenoNumber={batch.phenoNumber}
                    hasSeeds={!!breeding.phenoById(batch.phenoId)?.seedLotId}
                    hasPop={batches.some((b) => b.phenoId === batch.phenoId && b.isPopsPheno)}
                    strains={strains.allStrains.map(({ id, name, breeder, nicknames, isAutoflower }) => ({ id, name, breeder, nicknames, isAutoflower, phenos: [] }))}
                  />
                )}
                {/* Also on an archived one, to bring back a plant marked male by mistake. */}
                <EditPhenoSex
                  phenos={[
                    {
                      strainId: batch.strainId,
                      id: batch.phenoId,
                      number: batch.phenoNumber,
                      sex: batch.sex,
                      hasCurrentBatch: batches.some((b) => b.phenoId === batch.phenoId && isCurrent(b)),
                    },
                  ]}
                  archivesMales={settings.archivesMales}
                />
              </div>
            </section>

            {isCurrent(batch) && <OpenItems batchId={batch.id} items={batch.openItems.filter((i) => stillMatters(i, batch.stage))} />}

            <PlantList batchId={batch.id} plants={batchPlants(plants, batch, (otherId) => batchesById.get(otherId))} canChange={isCurrent(batch)} />
            {/* Before the harvest, its form asks. */}
            {batch.isHarvested && !batch.splitInto && <TaggedQuestion batchIds={[batch.id]} />}

            <MotherInfo
              batchId={batch.id}
              isMother={batch.isMother}
              canLog={isCurrent(batch)}
              history={batch.history.map(asDay)}
              clones={clones}
              unlinked={unlinked}
            />

            <section className="flex flex-col gap-3">
              <h2 className="text-lg font-medium">Day counts</h2>
              <DayCounts
                events={batch.history.map(({ type, occurredAt, isEstimated, notes }) => ({
                  type,
                  occurredAt,
                  isEstimated,
                  notes,
                }))}
                isAutoflower={batch.isAutoflower}
                popSprouts={batch.popSprouts}
              />
            </section>

            <Heights
              events={batch.history.map(({ type, occurredAt, isEstimated, notes, heightCm }) => ({
                type,
                occurredAt,
                isEstimated,
                notes,
                heightCm,
              }))}
              isAutoflower={batch.isAutoflower}
            />

            <SprayList sprays={sprayed.get(batch.id)?.sprays ?? []} isGrowing={isCurrent(batch) && !batch.isHarvested} />

            <RunoffGraph events={batch.history.flatMap(({ id, occurredAt, watering }) => (watering ? [{ id, occurredAt, watering }] : []))} />

            <WeightList events={batch.history} startingPlantCount={batch.yieldPlants} space={batch.space} />

            {(batch.isHarvested || batch.history.some((e) => isExtract(e.type))) && !batch.splitInto && (
              <Extracts
                batchId={batch.id}
                events={batch.history.map(({ id, type, occurredAt, weightGrams, outGrams, aspect }) => ({ id, type, occurredAt, weightGrams, outGrams, aspect }))}
              />
            )}

            {/* While it dries too, for a part that's done sooner. */}
            <Jars
              batchId={batch.id}
              events={batch.history.map(({ id, type, occurredAt, isEstimated, aspect, detail, meterReading, weightGrams }) => ({
                savedAt: savedAt.get(rootId(id, replaces)),
                type, occurredAt, isEstimated, aspect, detail, meterReading, weightGrams,
              }))}
              limits={{ jarLow: settings.jarLow, jarHigh: settings.jarHigh }}
              canAdd={batch.isHarvested && (batch.stage === "Drying" || batch.stage === "Dried" || batch.stage === "Archived")}
            />

            {/* Asked for once it's dry. One that went back to veg still shows the reviews it has. */}
            {(batch.history.some((e) => e.type === "smoke_review") ||
              (batch.isHarvested && (batch.stage === "Dried" || batch.stage === "Archived"))) && (
              <SmokeReviews
                batchId={batch.id}
                events={smokeEvents}
                reviewers={[...new Set(batches.flatMap((b) => b.history.flatMap((e) => e.reviewer ?? [])))].sort()}
              />
            )}

            {!conditions && <DryHints events={smokeEvents} />}
            {conditions && (
              <section className="flex flex-col gap-3">
                <h2 className="text-lg font-medium">Room conditions</h2>
                <DryHints events={smokeEvents} />
                <RoomConditions history={conditionHistory} {...conditions} />
              </section>
            )}

            <PastTasks run={past} batchId={batch.id} />

            <section className="flex flex-col gap-3">
              <h2 className="text-lg font-medium">Timeline</h2>
              <TimelineList items={items} plantOf={plantOf} photos={photos} about={about} history={dayEvents} />
              {lossesOn.length > 0 && (
                <p className="text-sm text-zinc-500">
                  Losses before the split are on{" "}
                  {lossesOn.map((b, i) => (
                    <span key={b.id}>
                      {i > 0 && " and "}
                      <BatchLink {...b} />
                    </span>
                  ))}
                  .
                </p>
              )}
            </section>
          </TaggedProvider>
          </BreedingProvider>
          </SprayProvider>
          </ZoneUseProvider>
        </ScoreWordsProvider>
        </WeighedAsProvider>
      </TagsProvider>
    </TestDatabaseProvider>
  );
}

export default function BatchPage({ params }: PageProps<"/batches/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeAndBack back={<BackToBatches />} />
      {/* E.g. a move or harvest logged on another phone (T156). */}
      <ReloadOnReturn />
      <Suspense fallback={<p className="text-zinc-500">Loading batch…</p>}>
        <BatchDetail params={params} />
      </Suspense>
    </main>
  );
}

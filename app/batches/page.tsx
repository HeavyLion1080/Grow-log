import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { phenos, strains } from "@/db/schema";
import { getRoomOptions, loadBatches } from "./batch-data";
import { BatchForm } from "./batch-form";
import { AddExistingBatch } from "./existing-batch";
import { LogEvent } from "./log-event-form";
import { MoveBatch } from "./move-form";
import { MoveSeveral } from "./move-several-form";
import { PopSeeds } from "./pop-seeds-form";
import { SplitBatch } from "./split-form";
import { AutoflowerAge, StageDay } from "./stage-day";
import { tagClass } from "./tag-class";
import { Unarchive } from "./unarchive-button";
import { UndoSplit } from "./undo-split-button";
import { VoidEvent } from "./void-event-form";

async function NewBatch() {
  await connection();

  const [allStrains, allPhenos, roomOptions] = await Promise.all([
    db.select().from(strains).orderBy(asc(strains.name), asc(strains.breeder)),
    db.select().from(phenos).orderBy(asc(phenos.number)),
    getRoomOptions(),
  ]);

  // Popping seeds makes its own phenos, so any strain will do.
  const popSeeds = allStrains.length > 0 && roomOptions.length > 0 && (
    <PopSeeds
      strains={allStrains.map(({ id, name, breeder, isAutoflower }) => ({
        id,
        name,
        breeder,
        isAutoflower,
        nextNumber:
          Math.max(0, ...allPhenos.filter((p) => p.strainId === id).map((p) => p.number)) + 1,
      }))}
      rooms={roomOptions}
    />
  );

  if (allPhenos.length === 0 || roomOptions.length === 0) {
    return (
      <div className="flex flex-col gap-1 text-zinc-500">
        {popSeeds}
        <p>Before you can add a batch:</p>
        {allPhenos.length === 0 && (
          <Link href="/strains" className="underline">
            Add a strain with at least one pheno
          </Link>
        )}
        {roomOptions.length === 0 && (
          <Link href="/rooms" className="underline">
            Add a room with at least one zone
          </Link>
        )}
      </div>
    );
  }

  // Only pass what the form shows, and skip strains with no phenos.
  const strainOptions = allStrains
    .map(({ id, name, breeder, isAutoflower }) => ({
      id,
      name,
      breeder,
      isAutoflower,
      phenos: allPhenos
        .filter((p) => p.strainId === id)
        .map((p) => ({ id: p.id, number: p.number, isKeeper: p.isKeeper })),
    }))
    .filter((s) => s.phenos.length > 0);

  return (
    <div className="flex flex-col gap-4">
      {popSeeds}
      <AddExistingBatch strains={strainOptions} rooms={roomOptions} />
      <BatchForm strains={strainOptions} rooms={roomOptions} />
    </div>
  );
}

async function BatchList() {
  await connection();

  const { batches, roomOptions, zoneNames } = await loadBatches();
  // Batches made by a split that was undone don't count.
  const counted = batches.filter((b) => !b.isSplitUndone);
  const split = counted.filter((b) => b.splitInto);
  const current = counted.filter((b) => !b.splitInto && b.stage !== "Archived");
  const archived = counted.filter((b) => !b.splitInto && b.stage === "Archived");

  return (
    <div className="flex flex-col gap-6">
      {current.length >= 2 && (
        <MoveSeveral
          batches={current.map((b) => ({
            id: b.id,
            name: `${b.strainName} #${b.phenoNumber}`,
            label: b.label,
            zoneName: (b.zoneId && zoneNames.get(b.zoneId)) || "No zone yet",
          }))}
          rooms={roomOptions}
        />
      )}
      {current.length === 0 ? (
        <p className="text-zinc-500">No current batches.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {current.map((b) => (
            <li key={b.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
              <div className="flex items-baseline gap-2">
                <Link href={`/batches/${b.id}`} className="font-medium underline">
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
                {b.isRooted && <span className={tagClass}>Rooted</span>}
                {b.isMother && <span className={tagClass}>Mother</span>}
              </div>
              {b.sown && (
                <AutoflowerAge sownAt={b.sown.occurredAt} isEstimated={b.sown.isEstimated} />
              )}
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {b.plantCount} {b.plantCount === 1 ? "plant" : "plants"} ·{" "}
                {(b.zoneId && zoneNames.get(b.zoneId)) ?? "No zone yet"}
              </p>
              {b.splitFrom && <p className="text-sm text-zinc-500">Split from {b.splitFrom.label}</p>}
              <div className="flex flex-wrap items-start gap-x-2">
                <MoveBatch batchId={b.id} rooms={roomOptions} />
                <LogEvent
                  batchId={b.id}
                  isClone={b.isClone}
                  isAutoflower={b.isAutoflower}
                  plantCount={b.plantCount}
                />
                {b.plantCount >= 2 && (
                  <SplitBatch
                    batchId={b.id}
                    label={b.label}
                    plantCount={b.plantCount}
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
                  rooms={roomOptions}
                  splitFrom={b.splitFrom}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      {split.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-zinc-600 dark:text-zinc-400">
            Split batches ({split.length})
          </summary>
          <ul className="mt-3 flex flex-col gap-3">
            {split.map((b) => (
              <li key={b.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                <div className="flex items-baseline gap-2">
                  <Link href={`/batches/${b.id}`} className="font-medium underline">
                    {b.strainName} #{b.phenoNumber}
                  </Link>
                  <span className="text-sm text-zinc-500">{b.label}</span>
                </div>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  Split into{" "}
                  {b.splitInto?.map((n) => `${n.label} (${n.startingPlantCount})`).join(", ")}
                </p>
                <div className="flex flex-wrap items-start gap-x-2">
                  <UndoSplit batchId={b.id} />
                  <VoidEvent
                    batchId={b.id}
                    events={b.voidChoices}
                    rooms={roomOptions}
                    isSplit
                    splitFrom={b.splitFrom}
                  />
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
      {archived.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-zinc-600 dark:text-zinc-400">
            Archived batches ({archived.length})
          </summary>
          <ul className="mt-3 flex flex-col gap-3">
            {archived.map((b) => (
              <li key={b.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                <div className="flex items-baseline gap-2">
                  <Link href={`/batches/${b.id}`} className="font-medium underline">
                    {b.strainName} #{b.phenoNumber}
                  </Link>
                  <span className="text-sm text-zinc-500">{b.label}</span>
                </div>
                <Unarchive batchId={b.id} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export default function BatchesPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <h1 className="text-2xl font-semibold">Batches</h1>
      <Suspense fallback={<p className="text-zinc-500">Loading form…</p>}>
        <NewBatch />
      </Suspense>
      <Suspense fallback={<p className="text-zinc-500">Loading batches…</p>}>
        <BatchList />
      </Suspense>
    </main>
  );
}

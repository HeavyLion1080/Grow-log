import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { batches, events, phenos, rooms, strains, zones } from "@/db/schema";
import { BatchForm, type RoomOption } from "./batch-form";
import { activeEvents, batchStatus, carriedOver, dateFixBlocker, voidBlocker } from "./batch-status";
import { ageStart, currentStageStart, isStageStartEstimated, stageStartedAt } from "./day-counter";
import { AddExistingBatch } from "./existing-batch";
import { LogEvent } from "./log-event-form";
import { MoveBatch } from "./move-form";
import { MoveSeveral } from "./move-several-form";
import { PopSeeds } from "./pop-seeds-form";
import { SplitBatch } from "./split-form";
import { AutoflowerAge, StageDay } from "./stage-day";
import { Unarchive } from "./unarchive-button";
import { UndoSplit } from "./undo-split-button";
import { VoidEvent } from "./void-event-form";

const tagClass = "rounded-full border border-zinc-300 px-2 text-xs dark:border-zinc-700";

/** Rooms with their zones, for the forms to pick from. Skips rooms with no zones. */
async function getRoomOptions(): Promise<RoomOption[]> {
  const [allRooms, allZones] = await Promise.all([
    db.select().from(rooms).orderBy(asc(rooms.createdAt)),
    db.select().from(zones).orderBy(asc(zones.label)),
  ]);
  return allRooms
    .map(({ id, name }) => ({
      id,
      name,
      zones: allZones.filter((z) => z.roomId === id).map((z) => ({ id: z.id, label: z.label })),
    }))
    .filter((r) => r.zones.length > 0);
}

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

  const [rows, allEvents, roomOptions] = await Promise.all([
    db
      .select({
        id: batches.id,
        label: batches.label,
        startingPlantCount: batches.startingPlantCount,
        isMother: batches.isMother,
        phenoId: batches.phenoId,
        splitEventId: batches.splitEventId,
        phenoNumber: phenos.number,
        strainName: strains.name,
        isAutoflower: strains.isAutoflower,
      })
      .from(batches)
      .innerJoin(phenos, eq(batches.phenoId, phenos.id))
      .innerJoin(strains, eq(phenos.strainId, strains.id))
      // Batches from one seed pop or split share a createdAt, so list those by pheno number, then label.
      .orderBy(desc(batches.createdAt), asc(phenos.number), asc(batches.label)),
    db
      .select({
        id: events.id,
        batchId: events.batchId,
        type: events.type,
        zoneId: events.zoneId,
        lossCount: events.lossCount,
        voidsEventId: events.voidsEventId,
        occurredAt: events.occurredAt,
        isEstimated: events.isEstimated,
        notes: events.notes,
      })
      .from(events)
      .orderBy(asc(events.occurredAt), asc(events.createdAt)),
    getRoomOptions(),
  ]);

  const eventsByBatch = new Map<string, typeof allEvents>();
  // Each split that still counts, and the batch that was split.
  const splitBatchIds = new Map<string, string>();
  for (const event of activeEvents(allEvents)) {
    if (event.type === "split") splitBatchIds.set(event.id, event.batchId);
    const list = eventsByBatch.get(event.batchId);
    if (list) list.push(event);
    else eventsByBatch.set(event.batchId, [event]);
  }
  const zoneNames = new Map(
    roomOptions.flatMap((r) => r.zones.map((z) => [z.id, `${r.name} · ${z.label}`] as const)),
  );

  const rowsById = new Map(rows.map((b) => [b.id, b]));
  const originalOf = (b: (typeof rows)[number]) =>
    rowsById.get((b.splitEventId && splitBatchIds.get(b.splitEventId)) ?? "");
  /** A batch's own events, after the history it carries on from the batch it was split from. */
  const historyOf = (b: (typeof rows)[number]): typeof allEvents => {
    const own = eventsByBatch.get(b.id) ?? [];
    const original = originalOf(b);
    return original ? [...carriedOver(historyOf(original)), ...own] : own;
  };

  // Batches made by a split that was undone don't count.
  const counted = rows.filter((b) => !b.splitEventId || splitBatchIds.has(b.splitEventId));
  const all = counted.map((b) => {
    const batchEvents = eventsByBatch.get(b.id) ?? [];
    const history = historyOf(b);
    const split = batchEvents.find((e) => e.type === "split");
    return {
      ...b,
      ...batchStatus(b.startingPlantCount, history),
      stageStartedAt: stageStartedAt(history),
      stageStart: currentStageStart(history),
      isStageStartEstimated: isStageStartEstimated(history),
      sown: b.isAutoflower ? ageStart(history) : undefined,
      isClone: history.some((e) => e.type === "cloned"),
      splitFrom: originalOf(b)?.label,
      splitInto: split && counted.filter((other) => other.splitEventId === split.id),
      // Includes batches from undone splits, since their labels stay taken.
      takenLabels: rows.filter((other) => other.phenoId === b.phenoId).map((other) => other.label),
      // Newest first, since the latest event is the likeliest mistake.
      voidChoices: batchEvents
        .map((e) => ({
          id: e.id,
          type: e.type,
          occurredAt: e.occurredAt,
          isEstimated: e.isEstimated,
          zoneName: e.type === "moved" && e.zoneId ? zoneNames.get(e.zoneId) : undefined,
          lossCount: e.lossCount,
          notes: e.notes,
          voidBlocker: voidBlocker(e.type, batchEvents),
          dateFixBlocker: dateFixBlocker(e.type, batchEvents),
        }))
        .reverse(),
    };
  });
  const split = all.filter((b) => b.splitInto);
  const current = all.filter((b) => !b.splitInto && b.stage !== "Archived");
  const archived = all.filter((b) => !b.splitInto && b.stage === "Archived");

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
                <span className="font-medium">
                  {b.strainName} #{b.phenoNumber}
                </span>
                <span className="text-sm text-zinc-500">{b.label}</span>
              </div>
              <div className="flex items-center gap-2 text-sm">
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
              {b.splitFrom && <p className="text-sm text-zinc-500">Split from {b.splitFrom}</p>}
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
                  <span className="font-medium">
                    {b.strainName} #{b.phenoNumber}
                  </span>
                  <span className="text-sm text-zinc-500">{b.label}</span>
                </div>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  Split into{" "}
                  {b.splitInto?.map((n) => `${n.label} (${n.startingPlantCount})`).join(", ")}
                </p>
                <div className="flex flex-wrap items-start gap-x-2">
                  <UndoSplit batchId={b.id} />
                  <VoidEvent batchId={b.id} events={b.voidChoices} isSplit splitFrom={b.splitFrom} />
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
                  <span className="font-medium">
                    {b.strainName} #{b.phenoNumber}
                  </span>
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

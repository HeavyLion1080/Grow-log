import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { batches, events, phenos, rooms, strains, zones } from "@/db/schema";
import { BatchForm, type RoomOption } from "./batch-form";
import { batchStatus, type StatusEvent } from "./batch-status";
import { LogEvent } from "./log-event-form";
import { MoveBatch } from "./move-form";
import { PopSeeds } from "./pop-seeds-form";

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
      strains={allStrains.map(({ id, name, breeder }) => ({
        id,
        name,
        breeder,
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
    .map(({ id, name, breeder }) => ({
      id,
      name,
      breeder,
      phenos: allPhenos
        .filter((p) => p.strainId === id)
        .map((p) => ({ id: p.id, number: p.number, isKeeper: p.isKeeper })),
    }))
    .filter((s) => s.phenos.length > 0);

  return (
    <div className="flex flex-col gap-4">
      {popSeeds}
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
        phenoNumber: phenos.number,
        strainName: strains.name,
      })
      .from(batches)
      .innerJoin(phenos, eq(batches.phenoId, phenos.id))
      .innerJoin(strains, eq(phenos.strainId, strains.id))
      // Batches from one seed pop share a createdAt, so list those by pheno number.
      .orderBy(desc(batches.createdAt), asc(phenos.number)),
    db
      .select({
        batchId: events.batchId,
        type: events.type,
        zoneId: events.zoneId,
        lossCount: events.lossCount,
      })
      .from(events)
      .orderBy(asc(events.occurredAt), asc(events.createdAt)),
    getRoomOptions(),
  ]);

  const eventsByBatch = new Map<string, StatusEvent[]>();
  for (const event of allEvents) {
    const list = eventsByBatch.get(event.batchId);
    if (list) list.push(event);
    else eventsByBatch.set(event.batchId, [event]);
  }
  const zoneNames = new Map(
    roomOptions.flatMap((r) => r.zones.map((z) => [z.id, `${r.name} · ${z.label}`] as const)),
  );

  const current = rows
    .map((b) => {
      const batchEvents = eventsByBatch.get(b.id) ?? [];
      return {
        ...b,
        ...batchStatus(b.startingPlantCount, batchEvents),
        isClone: batchEvents.some((e) => e.type === "cloned"),
      };
    })
    .filter((b) => b.stage !== "Archived");

  if (current.length === 0) {
    return <p className="text-zinc-500">No current batches.</p>;
  }

  return (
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
            <span>{b.stage ?? "No stage yet"}</span>
            {b.isRooted && <span className={tagClass}>Rooted</span>}
            {b.isMother && <span className={tagClass}>Mother</span>}
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {b.plantCount} {b.plantCount === 1 ? "plant" : "plants"} ·{" "}
            {(b.zoneId && zoneNames.get(b.zoneId)) ?? "No zone yet"}
          </p>
          <div className="flex flex-wrap items-start gap-x-2">
            <MoveBatch batchId={b.id} rooms={roomOptions} />
            <LogEvent batchId={b.id} isClone={b.isClone} plantCount={b.plantCount} />
          </div>
        </li>
      ))}
    </ul>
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

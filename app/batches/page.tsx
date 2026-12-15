import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { batches, phenos, rooms, strains, zones } from "@/db/schema";
import { BatchForm } from "./batch-form";

async function NewBatch() {
  await connection();

  const [allStrains, allPhenos, allRooms, allZones] = await Promise.all([
    db.select().from(strains).orderBy(asc(strains.name), asc(strains.breeder)),
    db.select().from(phenos).orderBy(asc(phenos.number)),
    db.select().from(rooms).orderBy(asc(rooms.createdAt)),
    db.select().from(zones).orderBy(asc(zones.label)),
  ]);

  if (allPhenos.length === 0 || allZones.length === 0) {
    return (
      <div className="flex flex-col gap-1 text-zinc-500">
        <p>Before you can add a batch:</p>
        {allPhenos.length === 0 && (
          <Link href="/strains" className="underline">
            Add a strain with at least one pheno
          </Link>
        )}
        {allZones.length === 0 && (
          <Link href="/rooms" className="underline">
            Add a room with at least one zone
          </Link>
        )}
      </div>
    );
  }

  // Only pass what the form shows, and skip strains and rooms with nothing to pick.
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
  const roomOptions = allRooms
    .map(({ id, name }) => ({
      id,
      name,
      zones: allZones.filter((z) => z.roomId === id).map((z) => ({ id: z.id, label: z.label })),
    }))
    .filter((r) => r.zones.length > 0);

  return <BatchForm strains={strainOptions} rooms={roomOptions} />;
}

async function BatchList() {
  await connection();

  const rows = await db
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
    .orderBy(desc(batches.createdAt));

  if (rows.length === 0) {
    return <p className="text-zinc-500">No batches yet.</p>;
  }

  return (
    <ul className="flex flex-col gap-3">
      {rows.map((b) => (
        <li key={b.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
          <div className="flex items-baseline gap-2">
            <span className="font-medium">
              {b.strainName} #{b.phenoNumber}
            </span>
            <span className="text-sm text-zinc-500">{b.label}</span>
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Started with {b.startingPlantCount} {b.startingPlantCount === 1 ? "plant" : "plants"}
            {b.isMother && " · Mother"}
          </p>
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

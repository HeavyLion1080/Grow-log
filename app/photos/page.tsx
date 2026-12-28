import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { requirePageAccess } from "@/app/access/require-access";
import { loadBatches } from "@/app/batches/batch-data";
import { isCurrent } from "@/app/batches/batch-status";
import { TestDatabaseProvider } from "@/app/batches/test-database";
import { databaseBadge } from "@/app/database-badge";
import { HomeLink } from "@/app/home-link";
import { loadPlants } from "@/app/plants/plant-data";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { tapLinkClass } from "@/app/tap-size";
import { PhotoDesk } from "./photo-desk";
import { hasPhotos } from "./storage";

async function Photos({ searchParams }: Pick<PageProps<"/photos">, "searchParams">) {
  const { table } = await searchParams;
  await connection();
  await requirePageAccess();
  if (!hasPhotos()) return <p>Photos aren&apos;t set up here yet.</p>;
  const { batches, roomOptions } = await loadBatches();
  const byId = new Map(batches.map((b) => [b.id, b]));
  const plants = (await loadPlants((id) => byId.get(id))).filter((p) => !p.isGone && !p.isUnsorted);
  const tables = roomOptions.flatMap((r) => r.tables.map((t) => ({ id: t.id, room: r.name, name: t.name, zones: t.zones })));
  const zones = new Map(tables.flatMap((t) => t.zones.map((z) => [z.id, { tableId: t.id, zone: z.label }] as const)));
  return (
    <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
      <PhotoDesk
        openTable={typeof table === "string" ? table : undefined}
        tables={tables.filter((t) => batches.some((b) => isCurrent(b) && b.zoneId && zones.get(b.zoneId)?.tableId === t.id)).map(({ id, room, name }) => ({ id, room, name }))}
        batches={batches.filter(isCurrent).map((b) => {
          const place = b.zoneId ? zones.get(b.zoneId) : undefined;
          return {
            id: b.id,
            strain: b.strainName,
            number: b.phenoNumber,
            label: b.label,
            plantCount: b.plantCount,
            tableId: place?.tableId,
            zone: place?.zone ?? "",
            events: b.history.map(({ type, occurredAt, isEstimated, notes }) => ({ type, occurredAt, isEstimated, notes })),
            plants: plants.filter((p) => p.batchId === b.id).map(({ id, code }) => ({ id, code })),
          };
        })}
      />
    </TestDatabaseProvider>
  );
}

export default function PhotosPage({ searchParams }: PageProps<"/photos">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeLink />
      <ReloadOnReturn />
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Photos</h1>
        <Link href="/photos/card" className={`${tapLinkClass} self-start text-sm`}>Print a card to show the size of a bud</Link>
      </div>
      <Suspense fallback={<p className="text-zinc-500">Loading photos…</p>}>
        <Photos searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

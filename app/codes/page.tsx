import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { requirePageAccess } from "@/app/access/require-access";
import { loadBatches } from "@/app/batches/batch-data";
import { isCurrent } from "@/app/batches/batch-status";
import { HomeAndBack } from "@/app/home-link";
import { loadPlants } from "@/app/plants/plant-data";
import { plantName } from "@/app/plants/plants";
import { loadRooms } from "@/app/rooms/room-data";
import { tapLinkClass } from "@/app/tap-size";
import { appAddress } from "./address";
import { CodeSheet, type Label } from "./code-sheet";

/** The labels of one room's tables or one batch's plants, or what there is to pick from. */
async function Codes({ searchParams }: Pick<PageProps<"/codes">, "searchParams">) {
  const { room: roomId, batch: batchId } = await searchParams;
  await connection();
  await requirePageAccess();
  const [allRooms, { batches }] = await Promise.all([loadRooms(), loadBatches()]);
  const byId = new Map(batches.map((b) => [b.id, b]));
  const plants = (await loadPlants((id) => byId.get(id))).filter((p) => !p.isGone && !p.isUnsorted);
  const rooms = allRooms.filter((r) => !r.isHidden).map((r) => ({ ...r, tables: r.tables.filter((t) => !t.isHidden) }));

  const room = rooms.find((r) => r.id === roomId);
  const batch = batches.find((b) => b.id === batchId);
  if (room || batch) {
    const labels: Label[] = room
      ? room.tables.map((t) => ({ id: t.id, path: `/t/${t.id}`, name: t.name, lines: [room.name] }))
      : plants
          .filter((p) => p.batchId === batch!.id)
          .map((p) => ({ id: p.id, path: `/p/${p.id}`, name: plantName(p.code), lines: [`${batch!.strainName} #${batch!.phenoNumber}`, batch!.label] }));
    return (
      <>
        <h2 className="text-lg font-medium print:hidden">{room ? `Tables in ${room.name}` : `Plants in ${batch!.label}`}</h2>
        {labels.length > 0 ? <CodeSheet labels={labels} address={appAddress(process.env)} /> : <p className="text-zinc-500">Nothing to print here yet.</p>}
      </>
    );
  }

  const withPlants = batches.filter((b) => isCurrent(b) && plants.some((p) => p.batchId === b.id));
  return (
    <>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Scan a code with your phone&apos;s camera to open that table or plant here. Scanning never logs anything by itself. A code keeps
        working after a rename or a move.
      </p>
      <section className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">Tables</h2>
        <ul className="flex flex-col">
          {rooms.filter((r) => r.tables.length > 0).map((r) => (
            <li key={r.id}><Link href={`/codes?room=${r.id}`} className={tapLinkClass}>{r.name}</Link></li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">Plants</h2>
        {withPlants.length === 0 ? (
          <p className="text-sm text-zinc-500">No plants have an ID yet. Give them one on their batch&apos;s page.</p>
        ) : (
          <ul className="flex flex-col">
            {withPlants.map((b) => (
              <li key={b.id}><Link href={`/codes?batch=${b.id}`} className={tapLinkClass}>{b.label} · {b.strainName} #{b.phenoNumber}</Link></li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export default function CodesPage({ searchParams }: PageProps<"/codes">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6 print:max-w-none print:p-0">
      <div className="print:hidden"><HomeAndBack href="/settings">Back to Settings</HomeAndBack></div>
      <h1 className="text-2xl font-semibold print:hidden">Codes to scan</h1>
      <Suspense fallback={<p className="text-zinc-500">Loading codes…</p>}>
        <Codes searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

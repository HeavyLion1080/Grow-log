import { Suspense } from "react";
import { connection } from "next/server";
import { requirePageAccess } from "@/app/access/require-access";
import { loadBatches } from "@/app/batches/batch-data";
import { isCurrent } from "@/app/batches/batch-status";
import { ForgetListView } from "@/app/batches/list-link";
import { roomGroups } from "@/app/batches/room-groups";
import { stageGroups } from "@/app/batches/stage-groups";
import { TestDatabaseProvider } from "@/app/batches/test-database";
import { databaseBadge } from "@/app/database-badge";
import { HomeAndBack } from "@/app/home-link";
import { counted, TableView, totals } from "@/app/home-rows";
import { loadTags } from "@/app/notes/tag-data";
import { TagsProvider } from "@/app/notes/tags-provider";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { findRoom, RoomHeader, zonesOf } from "../room-header";

/** What's in a room, table by table and zone by zone (T188), like Home by room. */
async function RoomPlants({ params }: PageProps<"/rooms/[id]/plants">) {
  const { id } = await params;
  await connection();
  await requirePageAccess();
  const room = await findRoom(id);
  const [{ batches, zoneNames, roomOptions }, tags] = await Promise.all([loadBatches(), loadTags()]);
  const zones = zonesOf(room.id, roomOptions);
  const here = roomGroups(
    stageGroups(batches).groups.flatMap((g) => g.batches),
    roomOptions,
    batches.filter((b) => !b.isSplitUndone && !b.splitInto && b.stage === "Dried"),
  ).all.find((r) => r.id === room.id);
  const free = here?.tables.reduce((sum, t) => sum + t.freeZones, 0) ?? 0;

  return (
    <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
      <TagsProvider value={tags}>
        <RoomHeader
          room={room}
          page="plants"
          batches={batches.filter((b) => isCurrent(b) && b.zoneId && zones.has(b.zoneId))}
          rooms={roomOptions}
        />
        {!here ? (
          <p className="text-zinc-500">Nothing to show. This room has no zones that can be used.</p>
        ) : (
          <section className="flex flex-col gap-3">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {totals(here.batchCount, here.plantCount)} · {counted(free, "zone", "zones")} free
            </p>
            <ul className="flex flex-col gap-4">
              {here.tables.map((t) => (
                <li key={t.id}>
                  <TableView t={t} isOpen zoneNames={zoneNames} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </TagsProvider>
    </TestDatabaseProvider>
  );
}

export default function RoomPlantsPage(props: PageProps<"/rooms/[id]/plants">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeAndBack href="/rooms">Back to Rooms</HomeAndBack>
      {/* So Back to Batches from a batch opened here doesn't go to an old filter. */}
      <ForgetListView />
      <ReloadOnReturn />
      <Suspense fallback={<p className="text-zinc-500">Loading room…</p>}>
        <RoomPlants {...props} />
      </Suspense>
    </main>
  );
}

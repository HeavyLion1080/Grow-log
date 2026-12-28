import { Suspense } from "react";
import { connection } from "next/server";
import { requirePageAccess } from "@/app/access/require-access";
import { loadBatches } from "@/app/batches/batch-data";
import { isPutAway, isCurrent } from "@/app/batches/batch-status";
import { ForgetListView } from "@/app/batches/list-link";
import { roomGroups } from "@/app/batches/room-groups";
import { stageGroups } from "@/app/batches/stage-groups";
import { StartButton } from "@/app/batches/water-buttons";
import { canWater } from "@/app/batches/watering";
import { TestDatabaseProvider } from "@/app/batches/test-database";
import { databaseBadge } from "@/app/database-badge";
import { HomeAndBack } from "@/app/home-link";
import { FreeZones, TableView, totals } from "@/app/home-rows";
import { loadTags } from "@/app/notes/tag-data";
import { TagsProvider } from "@/app/notes/tags-provider";
import { loadFindings } from "@/app/plants/spot-data";
import { SpotNote } from "@/app/plants/spot-notes";
import { loadTablePrograms } from "@/app/programs/load-table-programs";
import { loadPrograms } from "@/app/programs/program-data";
import { TablePrograms } from "@/app/programs/table-programs";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { loadRecipes } from "@/app/recipes/recipe-data";
import { FedBy } from "@/app/reservoirs/fill-forms";
import { loadFeeding, loadFills, loadLatestWater, loadReservoirs } from "@/app/reservoirs/reservoir-data";
import { feedingNow } from "@/app/reservoirs/reservoirs";
import { loadSettings } from "@/app/settings/load-settings";
import { EditPhenoSex } from "@/app/strains/edit-pheno-sex-form";
import { byLabel } from "../../zone-names";
import { findRoom, RoomHeader, zonesOf } from "../room-header";

/** What's in a room, table by table and zone by zone (T188), like Home by room. */
async function RoomPlants({ params, searchParams }: PageProps<"/rooms/[id]/plants">) {
  const { id } = await params;
  // Only one table, from its scanned code (T138).
  const { table: tableId } = await searchParams;
  await connection();
  await requirePageAccess();
  const room = await findRoom(id);
  const [{ batches, zoneNames, roomOptions }, settings, tags, reservoirs, feeding, fills, recipes, water] = await Promise.all([
    loadBatches(),
    loadSettings(),
    loadTags(),
    loadReservoirs(),
    loadFeeding(),
    loadFills(),
    loadRecipes(),
    loadLatestWater(),
  ]);
  const [programs, onTables, found] = await Promise.all([loadPrograms(), loadTablePrograms(batches, roomOptions), loadFindings({ batches, roomOptions })]);
  const feeds = feedingNow(feeding);
  const fedBy = (tableId: string) => {
    const reservoir = reservoirs.find((r) => r.id === feeds.get(tableId)?.reservoirId);
    return (
      reservoir && (
        <FedBy
          reservoir={reservoir}
          fills={fills.filter((f) => f.reservoirId === reservoir.id)}
          recipes={recipes}
          reading={water.newest.get(reservoir.id)}
          withEc={water.withEc.get(reservoir.id)}
        />
      )
    );
  };
  const onlyTable = roomOptions.find((r) => r.id === room.id)?.tables.find((t) => t.id === tableId);
  const zones = zonesOf(room.id, roomOptions);
  const zoneTables = new Map(roomOptions.flatMap((r) => r.tables.flatMap((t) => t.zones.map((z) => [z.id, t.id] as const))));
  const inRoom = batches.filter((b) => isCurrent(b) && b.zoneId && zones.has(b.zoneId));
  const here = roomGroups(
    stageGroups(batches).groups.flatMap((g) => g.batches),
    roomOptions,
    batches.filter((b) => !b.isSplitUndone && !b.splitInto && isPutAway(b.stage)),
  ).all.find((r) => r.id === room.id);
  const shown = here?.tables.filter((t) => !onlyTable || t.id === onlyTable.id) ?? [];
  // To sex a room in one walk (T229): every pheno growing here that isn't known, once, as they stand.
  const unsexed = [...Map.groupBy(
    shown.flatMap((t) => {
      const labels = new Map(roomOptions.find((r) => r.id === room.id)?.tables.find((o) => o.id === t.id)?.zones.map((z) => [z.id, z]));
      return t.batches
        .filter((b) => !b.sex && b.plantCount > 0 && (b.stage === "Seedling" || b.stage === "Clone" || b.stage === "Veg" || b.stage === "Flower"))
        .map((b) => ({ b, zone: labels.get(b.zoneId ?? "") }))
        .toSorted((x, y) => (x.zone && y.zone ? byLabel(x.zone, y.zone) : 0))
        .map(({ b, zone }) => ({ b, place: `${t.name}${zone ? ` · ${zone.label}` : ""}` }));
    }),
    ({ b }) => b.phenoId,
  ).values()].map((its) => ({
    id: its[0].b.phenoId,
    number: its[0].b.phenoNumber,
    sex: null,
    hasCurrentBatch: true,
    strainId: its[0].b.strainId,
    strainName: its[0].b.strainName,
    place: [...new Set(its.map((i) => i.place))].join(", "),
  }));

  return (
    <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
      <TagsProvider value={tags}>
        <RoomHeader
          room={room}
          page="plants"
          batches={inRoom}
          rooms={roomOptions}
          table={onlyTable && { name: onlyTable.name, batches: inRoom.filter((b) => onlyTable.zones.some((z) => z.id === b.zoneId)) }}
        />
        {!here || shown.length === 0 ? (
          <p className="text-zinc-500">{onlyTable && !room.hiddenAt ? "This table is hidden. Bring it back on the Rooms page to use it again." : "Nothing to show. This room has no zones that can be used."}</p>
        ) : (
          <section className="flex flex-col gap-3">
            {!onlyTable && <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {totals(here.batchCount, here.plantCount)} · <FreeZones tables={here.tables} isRoom />
            </p>}
            {!room.hiddenAt && <EditPhenoSex phenos={unsexed} archivesMales={settings.archivesMales} />}
            <ul className="flex flex-col gap-4">
              {shown.map((t) => (
                <li key={t.id}>
                  <TableView t={t} isOpen zoneNames={zoneNames} showWatered
                    fedBy={
                      <>
                        {fedBy(t.id)}
                        {found.spots
                          .filter((s) => zoneTables.get(s.zoneId) === t.id)
                          .map((s) => <SpotNote key={`${s.zoneId} ${s.what}`} finding={s} zone={zoneNames.get(s.zoneId) ?? t.name} nameOf={found.nameOf} />)}
                        {!room.hiddenAt && !onlyTable && t.batches.length > 0 && (
                          <div className="flex flex-col gap-2 py-1">
                            {t.batches.some(canWater) && (
                              <StartButton batchIds={t.batches.filter(canWater).map((b) => b.id)}>{`Log watering on ${t.name}`}</StartButton>
                            )}
                            <StartButton kind="see" batchIds={t.batches.map((b) => b.id)}>{`Log training, problem or rating on ${t.name}`}</StartButton>
                          </div>
                        )}
                        {!room.hiddenAt && (
                          <TablePrograms
                            tableId={t.id}
                            tableName={t.name}
                            on={onTables.filter((p) => p.tableId === t.id)}
                            programs={programs.filter((p) => !p.isHidden)}
                            fedBy={reservoirs.find((r) => r.id === feeds.get(t.id)?.reservoirId)?.name}
                          />
                        )}
                      </>
                    }
                  />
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

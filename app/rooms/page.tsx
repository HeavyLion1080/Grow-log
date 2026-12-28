import { isPutAway } from "../batches/batch-status";
import { isHarvestRoom } from "../../db/room-types";
import { requirePageAccess } from "@/app/access/require-access";
import { HomeLink } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { Suspense } from "react";
import { connection } from "next/server";
import { AddButton, AddMenu } from "../add-menu";
import { AddTable } from "./add-table-form";
import { EditRoom } from "./edit-room-form";
import { EditTable } from "./edit-table-form";
import Link from "next/link";
import { loadLatestReadings, loadTargets } from "./reading-data";
import { LatestReading } from "./reading-list";
import { loadRooms } from "./room-data";
import { RoomForm } from "./room-form";
import { RoomSearchList } from "./room-search-list";
import { HideButton } from "./hide-button";
import { gridOf } from "./zone-labels";
import { tapLinkClass } from "../tap-size";
import { loadBatches } from "../batches/batch-data";
import { pollenIn } from "../batches/pollen";
import { zoneUse } from "../batches/zone-use";
import { roomGroups } from "../batches/room-groups";
import { stageGroups } from "../batches/stage-groups";
import { FreeZones } from "../home-rows";
import { loadFeeding, loadLatestWater, loadReservoirs } from "../reservoirs/reservoir-data";
import { LatestWater, ReservoirForm } from "../reservoirs/reservoir-forms";
import { feedingNow, gallonsText } from "../reservoirs/reservoirs";

async function RoomList() {
  await connection();
  await requirePageAccess();

  const [all, latest, targets, { batches, roomOptions }] = await Promise.all([
    loadRooms(),
    loadLatestReadings(),
    loadTargets(),
    // For the free zones (T177).
    loadBatches(),
  ]);

  if (all.length === 0) {
    return (
      <>
        <p className="text-zinc-500">No rooms yet.</p>
        <AddButton>Add room</AddButton>
      </>
    );
  }
  const rooms = all.filter((r) => !r.isHidden);
  const inRooms = roomGroups(
    stageGroups(batches).groups.flatMap((g) => g.batches),
    roomOptions,
    batches.filter((b) => !b.isSplitUndone && !b.splitInto && isPutAway(b.stage)),
  ).all;
  const use = zoneUse(batches);
  /** What moving a table to a room would put together (T298). */
  const pollenOf = (table: (typeof all)[number]["tables"][number], roomId: string) => {
    const to = roomOptions.find((r) => r.id === roomId);
    return to && pollenIn(use, to, table.zones.flatMap((z) => use[z.id] ?? []));
  };
  const tablesOf = (id: string) => inRooms.find((r) => r.id === id)?.tables;

  return (
    <>
    <RoomSearchList
      rooms={rooms.map((room) => ({
        id: room.id,
        // What the search looks through. Only the tables that show.
        text: [room.name, room.type, ...room.tables.filter((t) => !t.isHidden).map((t) => t.name)].join(" "),
        card: (
          <>
            <div className="flex flex-wrap items-baseline gap-2">
              <Link href={`/rooms/${room.id}`} className={`${tapLinkClass} font-medium`}>
                {room.name}
              </Link>
              <span className="text-sm text-zinc-500">{room.type}</span>
              <EditRoom room={room} />
            </div>
            {tablesOf(room.id) && (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                <FreeZones tables={tablesOf(room.id)!} isRoom />
              </p>
            )}
            <LatestReading readings={latest.get(room.id) ?? []} targets={targets.filter((t) => t.roomId === room.id)} isDrying={isHarvestRoom(room.type)} />
            {!room.tables.some((t) => !t.isHidden) && <p className="text-sm text-zinc-500">No tables</p>}
            {room.tables.filter((t) => !t.isHidden).map((table) => (
              <div key={table.id} className="text-sm text-zinc-600 dark:text-zinc-400">
                {table.name}: {zonesLine(table.zones)}{" "}
                <EditTable
                  table={table}
                  others={room.tables.filter((t) => !t.isHidden && t.id !== table.id)}
                  rooms={rooms.filter((r) => r.id !== room.id).map(({ id, name, type }) => ({ id, name, type, pollen: pollenOf(table, id) }))}
                />
              </div>
            ))}
            <AddTable
              roomId={room.id}
              roomTables={room.tables.map((t) => t.name)}
              lastGrid={gridOf(
                room.tables.findLast((t) => !t.isHidden)?.zones.filter((z) => !z.isHidden).map((z) => z.spot) ?? [],
              )}
            />
            <HiddenList kind="table" items={room.tables.filter((t) => t.isHidden)} />
          </>
        ),
      }))}
    />
    <HiddenList kind="room" items={all.filter((r) => r.isHidden)} />
    </>
  );
}

/** "A1, A2", and how many zones are hidden since the table got smaller (T68). */
function zonesLine(zones: { label: string; isHidden: boolean }[]): string {
  const shown = zones.filter((z) => !z.isHidden).map((z) => z.label);
  const hidden = zones.length - shown.length;
  return `${shown.join(", ") || "No zones"}${hidden > 0 ? ` (${hidden} no longer used)` : ""}`;
}

/** The tanks that feed the tables (T20), each with its tables and newest reading. */
async function ReservoirList() {
  await connection();
  await requirePageAccess();

  const [all, feeding, latest, rooms] = await Promise.all([loadReservoirs(), loadFeeding(), loadLatestWater(), loadRooms()]);
  const now = feedingNow(feeding);
  const inUse = rooms.filter((r) => !r.isHidden).map((r) => ({ ...r, tables: r.tables.filter((t) => !t.isHidden) }));
  const feeds = (id: string) =>
    inUse
      .map((r) => ({ room: r.name, tables: r.tables.filter((t) => now.get(t.id)?.reservoirId === id).map((t) => t.name) }))
      .filter((r) => r.tables.length > 0)
      .map((r) => `${r.room}: ${r.tables.join(", ")}`);
  return (
    <>
      <ul className="flex flex-col gap-3">
        {all
          .filter((r) => !r.isHidden)
          .map((r) => (
            <li key={r.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
              <div className="flex flex-wrap items-baseline gap-2">
                <Link href={`/reservoirs/${r.id}`} className={`${tapLinkClass} font-medium`}>
                  {r.name}
                </Link>
                {r.capacityGallons !== null && <span className="text-sm text-zinc-500">{gallonsText(r.capacityGallons)}</span>}
              </div>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {feeds(r.id).length > 0 ? `Feeds ${feeds(r.id).join(" · ")}` : "Feeds no tables yet"}
              </p>
              <LatestWater reading={latest.newest.get(r.id)} withEc={latest.withEc.get(r.id)} />
            </li>
          ))}
      </ul>
      <ReservoirForm />
      <Link href="/recipes" className={`${tapLinkClass} self-start`}>
        Recipes
      </Link>
      <HiddenList kind="reservoir" items={all.filter((r) => r.isHidden)} />
    </>
  );
}

/** Rooms, tables or reservoirs that aren't used any more (T65). */
function HiddenList({ kind, items }: { kind: "room" | "table" | "reservoir"; items: { id: string; name: string }[] }) {
  if (items.length === 0) return null;
  return (
    <details>
      <summary className="text-sm text-zinc-600 dark:text-zinc-400">
        {items.length} hidden {items.length === 1 ? kind : `${kind}s`}
      </summary>
      <ul className="flex flex-col gap-2 pb-2">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {kind !== "table" ? (
              <Link href={`/${kind}s/${item.id}`} className={tapLinkClass}>
                {item.name}
              </Link>
            ) : (
              <span className="text-sm">{item.name}</span>
            )}
            <HideButton kind={kind} id={item.id} name={item.name} isHidden />
          </li>
        ))}
      </ul>
    </details>
  );
}

export default function RoomsPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeLink />
      <ReloadOnReturn />
      <AddMenu title="Rooms" add="Add room" form={<RoomForm />}>
        <Suspense fallback={<p className="text-zinc-500">Loading rooms…</p>}>
          <RoomList />
        </Suspense>
      </AddMenu>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Reservoirs</h2>
        <Suspense fallback={<p className="text-zinc-500">Loading reservoirs…</p>}>
          <ReservoirList />
        </Suspense>
      </section>
    </main>
  );
}

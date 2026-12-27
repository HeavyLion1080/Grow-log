import { requirePageAccess } from "@/app/access/require-access";
import { HomeLink } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { Suspense } from "react";
import { connection } from "next/server";
import { AddTable } from "./add-table-form";
import { EditRoom } from "./edit-room-form";
import { EditTable } from "./edit-table-form";
import Link from "next/link";
import { loadLatestReadings, loadTargets } from "./reading-data";
import { LatestReading } from "./reading-list";
import { loadRooms } from "./room-data";
import { RoomForm } from "./room-form";
import { gridOf } from "./zone-labels";
import { tapLinkClass } from "../tap-size";

async function RoomList() {
  await connection();
  await requirePageAccess();

  const [rooms, latest, targets] = await Promise.all([loadRooms(), loadLatestReadings(), loadTargets()]);

  if (rooms.length === 0) {
    return <p className="text-zinc-500">No rooms yet.</p>;
  }

  return (
    <ul className="flex flex-col gap-3">
      {rooms.map((room) => (
        <li key={room.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
          <div className="flex flex-wrap items-baseline gap-2">
            <Link href={`/rooms/${room.id}`} className={`${tapLinkClass} font-medium`}>
              {room.name}
            </Link>
            <span className="text-sm text-zinc-500">{room.type}</span>
            <EditRoom room={room} />
          </div>
          <LatestReading readings={latest.get(room.id) ?? []} targets={targets.filter((t) => t.roomId === room.id)} isDrying={room.type === "drying"} />
          {room.tables.length === 0 && <p className="text-sm text-zinc-500">No tables</p>}
          {room.tables.map((table) => (
            <div key={table.id} className="text-sm text-zinc-600 dark:text-zinc-400">
              {table.name}: {table.zones.map((z) => z.label).join(", ") || "No zones"}{" "}
              <EditTable table={table} />
            </div>
          ))}
          <AddTable
            roomId={room.id}
            roomTables={room.tables.map((t) => t.name)}
            lastGrid={gridOf(room.tables.at(-1)?.zones.map((z) => z.label) ?? [])}
          />
        </li>
      ))}
    </ul>
  );
}

export default function RoomsPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeLink />
      <ReloadOnReturn />
      <h1 className="text-2xl font-semibold">Rooms</h1>
      <RoomForm />
      <Suspense fallback={<p className="text-zinc-500">Loading rooms…</p>}>
        <RoomList />
      </Suspense>
    </main>
  );
}

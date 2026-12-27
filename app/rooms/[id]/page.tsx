import { requirePageAccess } from "@/app/access/require-access";
import { HomeAndBack } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { Suspense } from "react";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { db } from "@/db";
import { rooms } from "@/db/schema";
import { ClimateHistory, NowTiles } from "../climate";
import { loadedFrom, readRange } from "../climate-chart";
import { loadLatestReadings, loadRoomReadings, loadTargets } from "../reading-data";
import { AddReading } from "../reading-form";
import { RoomTargets } from "../target-form";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function RoomDetail({ params, searchParams }: PageProps<"/rooms/[id]">) {
  const [{ id }, { days }] = await Promise.all([params, searchParams]);
  await connection();
  await requirePageAccess();

  // Postgres refuses a malformed UUID, so check it first and show "not found" instead.
  if (!UUID.test(id)) notFound();
  const [room] = await db
    .select()
    .from(rooms)
    .where(eq(rooms.id, id.toLowerCase()));
  if (!room) notFound();
  const range = readRange(days);
  const [readings, latest, targets] = await Promise.all([
    loadRoomReadings(room.id, loadedFrom(range, new Date())),
    // Also when it's from before the days shown.
    loadLatestReadings(room.id),
    loadTargets([room.id]),
  ]);
  const newest = latest.get(room.id) ?? [];

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">{room.name}</h1>
        <p className="text-zinc-500">
          {room.type} room{room.hiddenAt && ", hidden. Bring it back on the Rooms page to use it again."}
        </p>
      </div>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Temp and humidity</h2>
        <NowTiles readings={newest} targets={targets} />
        {!room.hiddenAt && (
          <>
            <AddReading roomId={room.id} />
            <RoomTargets roomId={room.id} targets={targets} />
          </>
        )}
      </section>
      <ClimateHistory
        roomId={room.id}
        readings={readings}
        targets={targets}
        isDrying={room.type === "drying"}
        range={range}
      />
    </>
  );
}

export default function RoomPage(props: PageProps<"/rooms/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeAndBack href="/rooms">Back to Rooms</HomeAndBack>
      {/* E.g. a reading added on another phone (T167). */}
      <ReloadOnReturn />
      <Suspense fallback={<p className="text-zinc-500">Loading room…</p>}>
        <RoomDetail {...props} />
      </Suspense>
    </main>
  );
}

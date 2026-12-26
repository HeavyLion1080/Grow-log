import { requirePageAccess } from "@/app/access/require-access";
import { HomeAndBack } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { Suspense } from "react";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { db } from "@/db";
import { rooms } from "@/db/schema";
import { loadRoomReadings } from "../reading-data";
import { AddReading } from "../reading-form";
import { ReadingList } from "../reading-list";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function RoomDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection();
  await requirePageAccess();

  // Postgres refuses a malformed UUID, so check it first and show "not found" instead.
  if (!UUID.test(id)) notFound();
  const [room] = await db
    .select()
    .from(rooms)
    .where(eq(rooms.id, id.toLowerCase()));
  if (!room) notFound();
  const readings = await loadRoomReadings(room.id);

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">{room.name}</h1>
        <p className="text-zinc-500">{room.type} room</p>
      </div>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Temp and humidity</h2>
        <AddReading roomId={room.id} />
        <ReadingList readings={readings} />
      </section>
    </>
  );
}

export default function RoomPage({ params }: PageProps<"/rooms/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeAndBack href="/rooms">Back to Rooms</HomeAndBack>
      {/* E.g. a reading added on another phone (T167). */}
      <ReloadOnReturn />
      <Suspense fallback={<p className="text-zinc-500">Loading room…</p>}>
        <RoomDetail params={params} />
      </Suspense>
    </main>
  );
}

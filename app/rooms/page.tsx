import { Suspense } from "react";
import { connection } from "next/server";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { quadrants, rooms } from "@/db/schema";
import { RoomForm } from "./room-form";

async function RoomList() {
  await connection();

  const [allRooms, allQuadrants] = await Promise.all([
    db.select().from(rooms).orderBy(asc(rooms.createdAt)),
    db.select().from(quadrants).orderBy(asc(quadrants.label)),
  ]);

  if (allRooms.length === 0) {
    return <p className="text-zinc-500">No rooms yet.</p>;
  }

  return (
    <ul className="flex flex-col gap-3">
      {allRooms.map((room) => {
        const labels = allQuadrants.filter((q) => q.roomId === room.id).map((q) => q.label);
        return (
          <li key={room.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
            <div className="flex items-baseline gap-2">
              <span className="font-medium">{room.name}</span>
              <span className="text-sm text-zinc-500">{room.type}</span>
            </div>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {labels.length > 0 ? labels.join(", ") : "No quadrants"}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

export default function RoomsPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <h1 className="text-2xl font-semibold">Rooms</h1>
      <RoomForm />
      <Suspense fallback={<p className="text-zinc-500">Loading rooms…</p>}>
        <RoomList />
      </Suspense>
    </main>
  );
}

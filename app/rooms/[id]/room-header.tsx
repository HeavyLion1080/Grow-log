import { isPutAway } from "../../batches/batch-status";
import { isHarvestRoom } from "../../../db/room-types";
import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ComponentProps } from "react";
import type { RoomOption } from "@/app/batches/batch-form";
import { harvestCheck } from "@/app/batches/harvest";
import { pollenRisks } from "@/app/batches/pollen";
import { PollenNote } from "@/app/batches/pollen-note";
import { canWater } from "@/app/batches/watering";
import { pickable } from "@/app/batches/zone-search";
import { tapLinkClass } from "@/app/tap-size";
import { db } from "@/db";
import { rooms } from "@/db/schema";
import { RoomMenu } from "./room-menu";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The room in a page's link, or "not found". */
export async function findRoom(id: string) {
  // Postgres refuses a malformed UUID, so check it first and show "not found" instead.
  if (!UUID.test(id)) notFound();
  const [room] = await db
    .select()
    .from(rooms)
    .where(eq(rooms.id, id.toLowerCase()));
  if (!room) notFound();
  return room;
}

/** A room's zones, hidden ones too. */
export const zonesOf = (roomId: string, all: RoomOption[]): ReadonlySet<string> =>
  new Set(all.find((r) => r.id === roomId)?.tables.flatMap((t) => t.zones.map((z) => z.id)));

type InRoom = ComponentProps<typeof PollenNote>["risks"][number] & Parameters<typeof pollenRisks>[0][number];

/** The top of a room's two pages (T188): its name, the switch between them and the menu. */
export function RoomHeader({
  room,
  page,
  batches,
  rooms: all,
  table,
}: {
  room: Awaited<ReturnType<typeof findRoom>>;
  page: "environment" | "plants";
  /** The current batches in it. */
  batches: InRoom[];
  rooms: RoomOption[];
  /** Only this table, e.g. from its scanned code (T138), with the batches on it. */
  table?: { name: string; batches: InRoom[] };
}) {
  /** What the buttons are for. Pollen always goes by the whole room. */
  const here = table?.batches ?? batches;
  const pages = [
    { key: "environment", name: "Environment", href: `/rooms/${room.id}` },
    { key: "plants", name: "Plants", href: `/rooms/${room.id}/plants` },
  ];
  return (
    <div className="flex flex-col gap-2">
      <RoomMenu
        roomId={room.id}
        name={table?.name ?? room.name}
        isTable={table !== undefined}
        // Not on a hidden room: it's only there to look back at.
        isHidden={room.hiddenAt !== null}
        toHarvest={here.filter((b) => harvestCheck(b) === "harvest").map((b) => b.id)}
        toWater={here.filter(canWater).map((b) => b.id)}
        // Not dried ones: the list folds them away, so they would be ticked unseen.
        toLog={here.filter((b) => !isPutAway(b.stage)).map((b) => b.id)}
        hasDryingRoom={pickable(all).some((r) => isHarvestRoom(r.type))}
      />
      <p className="text-zinc-500">
        {table && `${room.name}, `}{room.type} room{room.hiddenAt && ", hidden. Bring it back on the Rooms page to use it again."}
      </p>
      <nav aria-label="This room" className="flex gap-6">
        {table && <Link href={`/rooms/${room.id}/plants`} className={tapLinkClass}>The whole room</Link>}
        {!table && pages.map((p) =>
          p.key === page ? (
            <span key={p.key} aria-current="page" className="inline-flex min-h-11 items-center font-medium">
              {p.name}
            </span>
          ) : (
            <Link key={p.key} href={p.href} className={tapLinkClass}>
              {p.name}
            </Link>
          ),
        )}
      </nav>
      <PollenNote risks={pollenRisks(batches, all).flatMap((r) => r.risks)} />
    </div>
  );
}

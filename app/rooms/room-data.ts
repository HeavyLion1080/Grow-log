import { asc } from "drizzle-orm";
import { db } from "@/db";
import { rooms, tables, zones } from "@/db/schema";
import { byAddedOrder } from "./new-tables";
import { byLabel } from "./zone-names";

// Server-side only.

/** Every room with its tables, both in the order they were added (`byAddedOrder`), and their zones, A1 first. */
export async function loadRooms() {
  const [allRooms, allTables, allZones] = await Promise.all([
    db.select().from(rooms).orderBy(asc(rooms.createdAt)),
    db.select().from(tables).orderBy(asc(tables.createdAt)),
    db.select({ id: zones.id, tableId: zones.tableId, label: zones.label }).from(zones),
  ]);
  return allRooms.sort(byAddedOrder).map((room) => ({
    id: room.id,
    name: room.name,
    type: room.type,
    tables: allTables
      .filter((t) => t.roomId === room.id)
      .sort(byAddedOrder)
      .map((t) => ({
        id: t.id,
        name: t.name,
        zones: allZones
          .filter((z) => z.tableId === t.id)
          .map((z) => ({ id: z.id, label: z.label }))
          .sort(byLabel),
      })),
  }));
}

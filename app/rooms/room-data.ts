import { asc } from "drizzle-orm";
import { db } from "@/db";
import { rooms, tables, zones } from "@/db/schema";
import { byAddedOrder } from "./new-tables";
import { byLabel } from "./zone-names";

// Server-side only.

/** Every room with its tables, both in the order they were added (`byAddedOrder`), and their zones, A1 first. Hidden ones too (T65, T68). */
export async function loadRooms() {
  const [allRooms, allTables, allZones] = await Promise.all([
    db.select().from(rooms).orderBy(asc(rooms.createdAt)),
    db.select().from(tables).orderBy(asc(tables.createdAt)),
    db
      .select({ id: zones.id, tableId: zones.tableId, label: zones.label, ownLabel: zones.ownLabel, hiddenAt: zones.hiddenAt })
      .from(zones),
  ]);
  // A table carried here from another room (T66) can go back, as if it never moved (T266).
  const cameFrom = new Map(allTables.filter((t) => t.hiddenAt && t.movedToTableId).map((t) => [t.movedToTableId!, allRooms.find((r) => r.id === t.roomId)?.name]));
  return allRooms.sort(byAddedOrder).map((room) => ({
    id: room.id,
    name: room.name,
    type: room.type,
    isHidden: room.hiddenAt !== null,
    tables: allTables
      .filter((t) => t.roomId === room.id)
      .sort(byAddedOrder)
      .map((t) => ({
        id: t.id,
        name: t.name,
        /** In feet, if the grower said (T128). */
        lengthFt: t.lengthFt,
        widthFt: t.widthFt,
        isHidden: t.hiddenAt !== null,
        cameFrom: cameFrom.get(t.id),
        zones: allZones
          .filter((z) => z.tableId === t.id)
          .map((z) => ({ id: z.id, label: z.ownLabel ?? z.label, spot: z.label, isHidden: z.hiddenAt !== null }))
          .sort(byLabel),
      })),
  }));
}

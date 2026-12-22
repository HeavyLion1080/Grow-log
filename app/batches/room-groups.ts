import type { RoomOption } from "./batch-form";
import { placesOf } from "./batch-view";
import { byDaysInStage, GROWING, type GroupBatch } from "./stage-groups";

// Home by room (T46): the same batches as by stage, walked room by room.

type Named = { id: string; name: string };
export type TableGroup<T> = Named & { batches: T[]; plantCount: number };
export type RoomGroup<T> = Named & { tables: TableGroup<T>[]; batchCount: number; plantCount: number };

type RoomBatch = GroupBatch & { plantCount: number; zoneId?: string | null };

/** Grow order, so within a zone a seedling comes before a flowering batch. */
function byStage(a: GroupBatch, b: GroupBatch): number {
  const order = (x: GroupBatch) => {
    const i = (GROWING as readonly string[]).indexOf(x.stage ?? "");
    return i === -1 ? GROWING.length : i;
  };
  return order(a) - order(b);
}

/**
 * Home's batches by room, then table, in the order of the Rooms page (`placesOf`, the same as the
 * Batches page). Within a table they go by zone (A2 before A10), then stage in grow order, then
 * most days in the stage. Pass it what `stageGroups` put on Home, so both views count the same
 * batches. Ones whose zone isn't on a room, or with no move yet, go in `noZone`. `empty` names the
 * rooms with nothing on Home, since that's where the next batch can go.
 */
export function roomGroups<T extends RoomBatch>(
  onHome: T[],
  rooms: RoomOption[],
): { rooms: RoomGroup<T>[]; noZone: T[]; empty: Named[] } {
  const places = placesOf(rooms);
  const placeOf = (b: T) => (b.zoneId ? places.get(b.zoneId) : undefined);
  const placed = onHome
    .filter((b) => placeOf(b))
    .sort(
      (a, b) =>
        placeOf(a)!.order.zone - placeOf(b)!.order.zone || byStage(a, b) || byDaysInStage(a, b),
    );

  const groups: RoomGroup<T>[] = [];
  for (const b of placed) {
    const { room, table } = placeOf(b)!;
    let roomGroup = groups.at(-1);
    if (roomGroup?.id !== room.id) {
      roomGroup = { id: room.id, name: room.name, tables: [], batchCount: 0, plantCount: 0 };
      groups.push(roomGroup);
    }
    let tableGroup = roomGroup.tables.at(-1);
    if (tableGroup?.id !== table.id) {
      tableGroup = { id: table.id, name: table.name, batches: [], plantCount: 0 };
      roomGroup.tables.push(tableGroup);
    }
    tableGroup.batches.push(b);
    tableGroup.plantCount += b.plantCount;
    roomGroup.batchCount += 1;
    roomGroup.plantCount += b.plantCount;
  }

  const full = new Set(groups.map((g) => g.id));
  return {
    rooms: groups,
    noZone: onHome.filter((b) => !placeOf(b)).sort((a, b) => byStage(a, b) || byDaysInStage(a, b)),
    empty: rooms.filter((r) => !full.has(r.id)).map(({ id, name }) => ({ id, name })),
  };
}

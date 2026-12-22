import type { RoomOption } from "./batch-form";
import { placesOf } from "./batch-view";
import { byDaysInStage, GROWING, type GroupBatch } from "./stage-groups";

// Home by room (T46): the same batches as by stage, walked room by room.

type Named = { id: string; name: string };
/** A table's zones, and how many of them no batch is in now (T176). */
type ZoneSpace = { zoneCount: number; freeZones: number };
export type TableGroup<T> = Named & ZoneSpace & { batches: T[]; plantCount: number };
/** A table with nothing on Home (T169), and whether dried batches are still on it. */
export type EmptyTable = Named & ZoneSpace & { hasDried: boolean };
export type RoomGroup<T> = Named & {
  tables: TableGroup<T>[];
  /** Its tables with nothing growing or drying, in the Rooms page's order (T169). */
  emptyTables: EmptyTable[];
  batchCount: number;
  plantCount: number;
};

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
 * rooms with nothing on Home, since that's where the next batch can go. `dried` are the current
 * dried batches, which Home leaves out but are still in their zones (T169): a table or room with
 * only those isn't free, so it's marked `hasDried`.
 *
 * Each table also says how many of its zones are free (T176): a zone is used while a batch on Home
 * or a dried batch is in it now (its latest move). A batch with no plants left doesn't use one,
 * since nothing stands there. Worked out, never stored.
 */
export function roomGroups<T extends RoomBatch>(
  onHome: T[],
  rooms: RoomOption[],
  dried: { zoneId?: string | null; plantCount: number }[] = [],
): { rooms: RoomGroup<T>[]; noZone: T[]; empty: (Named & { hasDried: boolean })[] } {
  const places = placesOf(rooms);
  const usedZones = new Set(
    [...onHome, ...dried].flatMap((b) => (b.zoneId && b.plantCount > 0 ? [b.zoneId] : [])),
  );
  const spaceOf = (zones: { id: string }[]): ZoneSpace => ({
    zoneCount: zones.length,
    freeZones: zones.filter((z) => !usedZones.has(z.id)).length,
  });
  const tableZones = new Map(rooms.flatMap((r) => r.tables.map((t) => [t.id, t.zones] as const)));
  const driedTables = new Set(
    dried.flatMap((b) => {
      // Like a used zone: a dried batch with no plants left isn't on the rack.
      const place = b.zoneId && b.plantCount > 0 ? places.get(b.zoneId) : undefined;
      return place ? [place.table.id] : [];
    }),
  );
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
      roomGroup = {
        id: room.id,
        name: room.name,
        tables: [],
        emptyTables: [],
        batchCount: 0,
        plantCount: 0,
      };
      groups.push(roomGroup);
    }
    let tableGroup = roomGroup.tables.at(-1);
    if (tableGroup?.id !== table.id) {
      tableGroup = {
        id: table.id,
        name: table.name,
        ...spaceOf(tableZones.get(table.id) ?? []),
        batches: [],
        plantCount: 0,
      };
      roomGroup.tables.push(tableGroup);
    }
    tableGroup.batches.push(b);
    tableGroup.plantCount += b.plantCount;
    roomGroup.batchCount += 1;
    roomGroup.plantCount += b.plantCount;
  }

  for (const group of groups) {
    const used = new Set(group.tables.map((t) => t.id));
    const room = rooms.find((r) => r.id === group.id);
    group.emptyTables = (room?.tables ?? [])
      .filter((t) => !used.has(t.id))
      .map(({ id, name, zones }) => ({
        id,
        name,
        hasDried: driedTables.has(id),
        ...spaceOf(zones),
      }));
  }
  const full = new Set(groups.map((g) => g.id));
  return {
    rooms: groups,
    noZone: onHome.filter((b) => !placeOf(b)).sort((a, b) => byStage(a, b) || byDaysInStage(a, b)),
    empty: rooms
      .filter((r) => !full.has(r.id))
      .map(({ id, name, tables }) => ({
        id,
        name,
        hasDried: tables.some((t) => driedTables.has(t.id)),
      })),
  };
}

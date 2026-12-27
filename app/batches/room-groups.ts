import type { RoomOption } from "./batch-form";
import { placesOf } from "./batch-view";
import { pickable } from "./zone-search";
import { byDaysInStage, GROWING, type GroupBatch } from "./stage-groups";
import { byLabel } from "../rooms/zone-names";

// Home by room (T46, T182b): the same batches as by stage, walked room by room.

type Named = { id: string; name: string };
/** A table's zones, and how many of them no batch is in now (T176). */
type ZoneSpace = { zoneCount: number; freeZones: number };
/**
 * One line of a table's zones (T182b): a zone with what's in it, or a run of 2 or more empty
 * zones in a row of the grid, e.g. A5 to A8, so a big table doesn't bury its batches.
 */
export type ZoneLine<T> =
  | { kind: "zone"; id: string; label: string; batches: T[]; hasDried: boolean }
  | { kind: "empty"; firstLabel: string; lastLabel: string; count: number };
export type TableGroup<T> = Named &
  ZoneSpace & {
    batches: T[];
    plantCount: number;
    /** Every zone in label order, empty ones too (T182b). */
    zones: ZoneLine<T>[];
    /** A dried batch is in one of its zones (T169). */
    hasDried: boolean;
    /**
     * What stands in each used zone that can free up by itself (T177): not a hidden one, which never
     * gets used again, nor one with a dried batch, which only leaves when someone moves it.
     */
    used: T[][];
  };
export type RoomGroup<T> = Named & {
  /** Every table of the room in the Rooms page's order, empty ones too (T182b). */
  tables: TableGroup<T>[];
  batchCount: number;
  plantCount: number;
};

type RoomBatch = GroupBatch & { plantCount: number; zoneId?: string | null };

/** True if a batch takes up the zone it's in: one with no plants left doesn't (T176). */
export function usesZone(b: { zoneId?: string | null; plantCount: number }): boolean {
  return Boolean(b.zoneId) && b.plantCount > 0;
}

/** Grow order, so within a zone a seedling comes before a flowering batch. */
export function byStage(a: GroupBatch, b: GroupBatch): number {
  const order = (x: GroupBatch) => {
    const i = (GROWING as readonly string[]).indexOf(x.stage ?? "");
    return i === -1 ? GROWING.length : i;
  };
  return order(a) - order(b);
}

/** A zone's row in the grid, "A" for A12. A label typed by hand before T13 is its own row. */
function rowOf(label: string): string {
  return /^([A-Za-z]+)\d+$/.exec(label)?.[1] ?? label;
}

/**
 * A table's zones in label order (A2 before A10), each with its batches, and runs of 2 or more
 * empty zones in one row folded into one line. A run never crosses rows, so the list still goes
 * front to back, and a zone with a dried batch breaks it.
 */
export function zoneLines<T>(
  zones: { id: string; label: string; spot?: string }[],
  batchesIn: (zoneId: string) => T[],
  hasDried: (zoneId: string) => boolean,
): ZoneLine<T>[] {
  const lines: ZoneLine<T>[] = [];
  let run: { id: string; label: string; row: string }[] = [];
  const endRun = () => {
    if (run.length === 1) {
      lines.push({ kind: "zone", id: run[0].id, label: run[0].label, batches: [], hasDried: false });
    } else if (run.length > 1) {
      lines.push({
        kind: "empty",
        firstLabel: run[0].label,
        lastLabel: run.at(-1)!.label,
        count: run.length,
      });
    }
    run = [];
  };
  for (const z of zones.toSorted(byLabel)) {
    const batches = batchesIn(z.id);
    const dried = hasDried(z.id);
    if (batches.length === 0 && !dried) {
      const row = rowOf(z.spot ?? z.label);
      if (run.length > 0 && run[0].row !== row) endRun();
      run.push({ id: z.id, label: z.label, row });
      continue;
    }
    endRun();
    lines.push({ kind: "zone", id: z.id, label: z.label, batches, hasDried: dried });
  }
  endRun();
  return lines;
}

/**
 * Home's batches by room, then table, in the order of the Rooms page (`placesOf`, the same as the
 * Batches page). Each room with something on Home lists all its tables, and each table all its
 * zones (`zoneLines`). Within a zone batches go by stage in grow order, then most days in the
 * stage. Pass it what `stageGroups` put on Home, so both views count the same batches. Ones whose
 * zone isn't on a room, or with no move yet, go in `noZone`. `empty` names the rooms with nothing
 * on Home, since that's where the next batch can go. `dried` are the current dried batches, which
 * Home leaves out but are still in their zones (T169): a zone, table or room with only those isn't
 * free, so it's marked `hasDried`. `all` has every room, also with nothing on Home (T188).
 *
 * Each table also says how many of its zones are free (T176): a zone is used while a batch on Home
 * or a dried batch is in it now (its latest move). A batch with no plants left doesn't use one,
 * since nothing stands there, though it's still listed in its zone. Worked out, never stored.
 */
export function roomGroups<T extends RoomBatch>(
  onHome: T[],
  allRooms: RoomOption[],
  dried: { zoneId?: string | null; plantCount: number }[] = [],
): { rooms: RoomGroup<T>[]; all: RoomGroup<T>[]; noZone: T[]; empty: (RoomGroup<T> & { hasDried: boolean })[] } {
  // A hidden zone isn't free space (T65), but a batch that's back in one, e.g. unarchived, still shows.
  const rooms = pickable(allRooms, new Set([...onHome, ...dried].flatMap((b) => b.zoneId ?? [])));
  const places = placesOf(rooms);
  const usedZones = new Set(
    [...onHome, ...dried].flatMap((b) => (usesZone(b) ? [b.zoneId!] : [])),
  );
  // Like a used zone: a dried batch with no plants left isn't on the rack.
  const driedZones = new Set(
    dried.flatMap((b) => (usesZone(b) && places.has(b.zoneId!) ? [b.zoneId!] : [])),
  );
  const isPlaced = (b: T) => Boolean(b.zoneId && places.has(b.zoneId));
  const byZone = new Map<string, T[]>();
  for (const b of onHome.filter(isPlaced)) {
    byZone.set(b.zoneId!, [...(byZone.get(b.zoneId!) ?? []), b]);
  }
  for (const list of byZone.values()) list.sort((a, b) => byStage(a, b) || byDaysInStage(a, b));
  const inZone = (id: string) => byZone.get(id) ?? [];

  const all = rooms.map((room): RoomGroup<T> => {
    const tables = room.tables.map((t): TableGroup<T> => {
      const batches = t.zones.toSorted(byLabel).flatMap((z) => inZone(z.id));
      return {
        id: t.id,
        name: t.name,
        zoneCount: t.zones.length,
        freeZones: t.zones.filter((z) => !usedZones.has(z.id)).length,
        batches,
        plantCount: batches.reduce((sum, b) => sum + b.plantCount, 0),
        zones: zoneLines(t.zones, inZone, (id) => driedZones.has(id)),
        hasDried: t.zones.some((z) => driedZones.has(z.id)),
        used: t.zones.flatMap((z) => {
          const standing = z.isHidden || driedZones.has(z.id) ? [] : inZone(z.id).filter(usesZone);
          return standing.length > 0 ? [standing] : [];
        }),
      };
    });
    const batchCount = tables.reduce((sum, t) => sum + t.batches.length, 0);
    const plantCount = tables.reduce((sum, t) => sum + t.plantCount, 0);
    return { id: room.id, name: room.name, tables, batchCount, plantCount };
  });
  const groups = all.filter((r) => r.batchCount > 0);

  const full = new Set(groups.map((g) => g.id));
  return {
    rooms: groups,
    all,
    noZone: onHome
      .filter((b) => !isPlaced(b))
      .sort((a, b) => byStage(a, b) || byDaysInStage(a, b)),
    empty: all
      .filter((r) => !full.has(r.id))
      .map((r) => ({ ...r, hasDried: r.tables.some((t) => t.hasDried) })),
  };
}

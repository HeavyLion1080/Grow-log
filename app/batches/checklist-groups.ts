import type { RoomOption } from "./batch-form";

// How BatchChecklist folds its batches (T109): by room, then table, then zone.

export type GroupItem = {
  value: string;
  zoneId?: string;
  isMother?: boolean;
  /** The plants left now. Left out where only batches are counted. */
  plantCount?: number;
  /** Left out of "Tick all", e.g. a dried batch. It can still be ticked by hand. */
  isLeftOut?: boolean;
};

export type ZoneGroup<T> = { id: string; label: string; items: T[] };
export type TableGroup<T> = { id: string; name: string; items: T[]; zones: ZoneGroup<T>[] };
export type RoomGroup<T> = { id: string; name: string; tables: TableGroup<T>[] };

export const NO_ZONE = "none";
/** A table with more batches than this starts with its zones folded. */
const FEW_BATCHES = 8;

/**
 * The batches by room, table and zone, in the order of the zone list (A2 before A10). Empty ones
 * are left out. Batches in no listed zone come last, under "No zone yet", so none goes missing.
 */
export function groupItems<T extends GroupItem>(items: T[], rooms: RoomOption[]): RoomGroup<T>[] {
  const byZone = new Map<string, T[]>();
  const known = new Set(rooms.flatMap((r) => r.tables.flatMap((t) => t.zones.map((z) => z.id))));
  for (const item of items) {
    const key = item.zoneId && known.has(item.zoneId) ? item.zoneId : NO_ZONE;
    byZone.set(key, [...(byZone.get(key) ?? []), item]);
  }

  const groups = rooms
    .map((r) => ({
      id: r.id,
      name: r.name,
      tables: r.tables
        .map((t) => {
          const zones = t.zones
            .map((z) => ({ id: z.id, label: z.label, items: byZone.get(z.id) ?? [] }))
            .filter((z) => z.items.length > 0);
          return { id: t.id, name: t.name, items: zones.flatMap((z) => z.items), zones };
        })
        .filter((t) => t.zones.length > 0),
    }))
    .filter((r) => r.tables.length > 0);

  const rest = byZone.get(NO_ZONE);
  if (!rest) return groups;
  const zones = [{ id: NO_ZONE, label: "", items: rest }];
  return [
    ...groups,
    { id: NO_ZONE, name: "", tables: [{ id: NO_ZONE, name: "No zone yet", items: rest, zones }] },
  ];
}

/** Whether a table starts open: only when it's the one table listed. */
export function tableStartsOpen(groups: RoomGroup<unknown>[]): boolean {
  return groups.reduce((sum, r) => sum + r.tables.length, 0) === 1;
}

/** Whether a table's zones start open once the table is. */
export function zonesStartOpen(table: TableGroup<unknown>): boolean {
  return table.items.length <= FEW_BATCHES;
}

/** What a folded table or zone says about its batches, and what its "Tick all" does. */
export function tickState(items: GroupItem[], ticked: ReadonlySet<string>) {
  const tickable = items.filter((i) => !i.isLeftOut);
  const tickedCount = items.filter((i) => ticked.has(i.value)).length;
  // With nothing for "Tick all" to tick, it can only untick what was ticked by hand.
  const isAllTicked =
    tickable.length > 0 ? tickable.every((i) => ticked.has(i.value)) : tickedCount > 0;
  return {
    tickedCount,
    /** The plants in all of them, ticked or not. Undefined where they aren't counted. */
    plantCount: items.some((i) => i.plantCount !== undefined)
      ? items.reduce((sum, i) => sum + (i.plantCount ?? 0), 0)
      : undefined,
    motherCount: items.filter((i) => i.isMother).length,
    leftOutCount: items.length - tickable.length,
    isAllTicked,
    /** The ones the button ticks, or unticks if all are. Unticking takes the left out ones too. */
    values: (isAllTicked ? items : tickable).map((i) => i.value),
  };
}

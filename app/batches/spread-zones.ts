import type { ZoneUse } from "./zone-use";

type SpreadRoom = { tables: { zones: { id: string; label: string }[] }[] };

/** The zones a pop spread one plant each goes in (T234): from the picked one on over its table, skipping any that's in use. Can be too few. */
export function spreadZones(rooms: SpreadRoom[], use: ZoneUse, zoneId: string, count: number): { id: string; label: string }[] {
  const zones = rooms.flatMap((r) => r.tables).find((t) => t.zones.some((z) => z.id === zoneId))?.zones ?? [];
  return zones
    .slice(zones.findIndex((z) => z.id === zoneId))
    .filter((z) => z.id === zoneId || !use[z.id])
    .slice(0, Math.max(0, count));
}

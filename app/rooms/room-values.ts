import type { SavedZone } from "./zone-labels";

// Used in the browser and on the server. No server-only imports.

/**
 * What the edit forms can change, as one text. A form sends it as it was when it opened, so the
 * server can tell if the room or table was changed since and refuse to put old values back.
 */
export function roomValues(room: { name: string; type: string }): string {
  return JSON.stringify([room.name, room.type]);
}

/** A table's name and its zones, in any order. */
export function tableValues(table: { name: string; zones: SavedZone[] }): string {
  return JSON.stringify([table.name, table.zones.map((z) => JSON.stringify([z.spot, z.label, z.isHidden])).sort()]);
}

/** The tables a room has, so removing it can't take along one that was added since. */
export function roomTables(tableIds: string[]): string {
  return JSON.stringify([...tableIds].sort());
}

/** "Table 3" for a room with 2 tables, or the next number that isn't taken, ignoring capitals. */
export function nextTableName(names: string[]): string {
  const taken = new Set(names.map((n) => n.toLowerCase()));
  let n = names.length + 1;
  while (taken.has(`table ${n}`)) n++;
  return `Table ${n}`;
}

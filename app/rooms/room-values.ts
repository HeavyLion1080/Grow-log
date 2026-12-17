// Shared by the edit forms (browser) and the server actions. No server-only imports.

/**
 * A room as its edit form opened it, as one text. The form sends it back, so the server can tell
 * if the room was changed since.
 */
export function roomValues(room: { name: string; type: string }): string {
  return JSON.stringify([room.name, room.type]);
}

/** A table and its zones as its edit form opened them, as one text. Like roomValues. */
export function tableValues(table: { name: string; zones: { label: string }[] }): string {
  return JSON.stringify([table.name, table.zones.map((z) => z.label).sort()]);
}

// Used in the browser and on the server. No server-only imports.

/** How a table is named on every page, e.g. "Flower room 1 · Table 2". */
export function tableName(room: string, table: string): string {
  return `${room} · ${table}`;
}

/** How a zone is named on every page. Has the table, since every table can have an A1. */
export function zoneName(room: string, table: string, label: string): string {
  return `${tableName(room, table)} · ${label}`;
}

/**
 * Sorts zones the way a grower reads them, so A2 comes before A10. One with its own label (T64) goes
 * by its spot in the grid, so a table keeps its order whatever its zones are called.
 */
export function byLabel(a: { label: string; spot?: string }, b: { label: string; spot?: string }): number {
  return (a.spot ?? a.label).localeCompare(b.spot ?? b.label, "en", { numeric: true });
}

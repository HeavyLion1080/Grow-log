// Shared by the form (browser) and the server action. No server-only imports.
export const MAX_ROWS = 26; // One letter per row.
export const MAX_ZONES = 200;

export type Grid = { rows: number; columns: number };

/** Reads the typed rows and columns, or says what's wrong with them. */
export function readGrid(rows: string, columns: string): { grid?: Grid; error?: string } {
  const grid = { rows: wholeNumber(rows), columns: wholeNumber(columns) };
  if (!grid.rows || !grid.columns) return { error: "Rows and columns must be 1 or more." };
  if (grid.rows > MAX_ROWS) return { error: `A table can't have more than ${MAX_ROWS} rows.` };
  if (grid.rows * grid.columns > MAX_ZONES) {
    return { error: `A table can't have more than ${MAX_ZONES} zones.` };
  }
  return { grid };
}

/** The labels of a table's zones, row by row: A1, A2, then B1, B2. */
export function zoneLabels({ rows, columns }: Grid): string[][] {
  return Array.from({ length: rows }, (_, row) =>
    Array.from({ length: columns }, (_, column) => `${String.fromCharCode(65 + row)}${column + 1}`),
  );
}

/** 0 if it isn't a whole number. */
function wholeNumber(text: string): number {
  return /^\d{1,4}$/.test(text.trim()) ? Number(text) : 0;
}

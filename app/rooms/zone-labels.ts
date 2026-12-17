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

/**
 * A table's rows and columns, worked out from its zone labels. Undefined unless they're a full grid
 * from A1, e.g. for a table with hand-typed labels from before T13.
 */
export function gridOf(labels: string[]): Grid | undefined {
  let rows = 0;
  let columns = 0;
  for (const label of labels) {
    const match = /^([A-Z])([1-9]\d*)$/.exec(label);
    if (!match) return undefined;
    rows = Math.max(rows, match[1].charCodeAt(0) - 64);
    columns = Math.max(columns, Number(match[2]));
  }
  if (rows === 0 || new Set(labels).size !== rows * columns) return undefined;
  return { rows, columns };
}

/**
 * Reads the rows and columns typed for a table that already has `current`. A table can only grow,
 * since zones are never deleted: batches may have been moved to them.
 */
export function readBiggerGrid(
  rows: string,
  columns: string,
  current: Grid,
): { grid?: Grid; error?: string } {
  const { grid, error } = readGrid(rows, columns);
  if (!grid) return { error };
  if (grid.rows < current.rows || grid.columns < current.columns) {
    return {
      error: `A table can't get fewer rows or columns, since zones are never taken away. It has ${current.rows} rows and ${current.columns} columns.`,
    };
  }
  return { grid };
}

/** The labels a bigger grid adds, row by row. */
export function addedLabels(grid: Grid, current: Grid): string[] {
  return zoneLabels(grid)
    .flat()
    .filter((label) => {
      const row = label.charCodeAt(0) - 64;
      return row > current.rows || Number(label.slice(1)) > current.columns;
    });
}

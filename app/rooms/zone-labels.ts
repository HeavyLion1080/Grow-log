// Shared by the form (browser) and the server action. No server-only imports.
export const MAX_ROWS = 26; // One letter per row.
export const MAX_ZONES = 200;

/** The longest label a grower can give a zone. The same limit as the database's (T64). */
export const MAX_OWN_LABEL = 20;

/** A saved zone: the label it shows, and its spot in the grid. */
export type SavedZone = { label: string; spot: string; isHidden: boolean };

/** The form field with the grower's own label for a spot. */
export const ownLabelField = (spot: string) => `own:${spot}`;

/**
 * The rest of the labels from the first box, by each zone's place in the table: "T-001" gives the fifth
 * zone "T-005" (T264). Undefined if it doesn't end in a number, or one would be too long.
 */
export function countUp(first: string, count: number): string[] | undefined {
  const match = /^(.*?)(\d+)$/.exec(first.trim());
  if (!match) return undefined;
  const [, prefix, digits] = match;
  // A tag can have more digits than a number holds.
  const labels = Array.from({ length: count }, (_, i) => `${prefix}${String(BigInt(digits) + BigInt(i)).padStart(digits.length, "0")}`);
  return labels.every((l) => l.length <= MAX_OWN_LABEL) ? labels : undefined;
}

/**
 * Why a table can't have these labels: two zones would show the same one, ignoring capitals. Only
 * for labels that are new, so a table that already had two alike can still be renamed.
 */
export function labelClash(all: { label: string; spot: string; isHidden: boolean; isNew: boolean }[]): string | undefined {
  const key = (label: string) => label.toLowerCase();
  for (const z of all.filter((x) => x.isNew)) {
    const other = all.find((x) => x !== z && key(x.label) === key(z.label));
    if (!other) continue;
    return other.isHidden
      ? `"${other.label}" is still the label of ${other.spot}, a hidden zone. Make the table bigger to bring that one back and change its label, or pick another. Nothing was saved.`
      : `Two zones would be called "${z.label}". Give each zone its own label. Nothing was saved.`;
  }
  return undefined;
}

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

/** The rows and columns of a table's zones, or undefined if their labels aren't a full grid. */
export function gridOf(labels: string[]): Grid | undefined {
  const rows = new Set(labels.map((l) => l[0])).size;
  const columns = Math.max(0, ...labels.map((l) => Number(l.slice(1)) || 0));
  if (rows === 0 || columns === 0 || rows > MAX_ROWS) return undefined;
  const grid = { rows, columns };
  const expected = zoneLabels(grid).flat();
  const given = new Set(labels);
  return expected.length === labels.length && expected.every((l) => given.has(l)) ? grid : undefined;
}

/** Which labels a new grid adds to a table, and which of its zones it cuts, A1 first. */
export function resizeZones(labels: string[], grid: Grid): { add: string[]; cut: string[] } {
  const next = zoneLabels(grid).flat();
  const nextSet = new Set(next);
  const now = new Set(labels);
  return {
    add: next.filter((l) => !now.has(l)),
    cut: labels.filter((l) => !nextSet.has(l)).sort(byText),
  };
}

function byText(a: string, b: string): number {
  return a.localeCompare(b, "en", { numeric: true });
}

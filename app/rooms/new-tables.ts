// Used in the browser and on the server. No server-only imports.
import { nextTableName } from "./room-values";
import { type Grid, readGrid } from "./zone-labels";

/** The most tables the Add room form takes at once. More can be added later with "Add table". */
export const MAX_NEW_TABLES = 20;

/** How two table names are compared: spaces at the ends and capitals don't count. */
export function tableNameKey(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Reads the tables of the Add room form, in page order, from its repeated `tableName`, `rows`
 * and `columns` fields. Says which table is wrong, so nothing is saved.
 */
export function readTables(
  names: string[],
  rows: string[],
  columns: string[],
): { tables: { name: string; grid: Grid }[]; error?: undefined } | { error: string } {
  if (names.length !== rows.length || names.length !== columns.length) {
    return { error: "The form was sent incomplete. Nothing was saved. Please try again." };
  }
  if (names.length === 0) return { error: "A room needs at least one table." };
  if (names.length > MAX_NEW_TABLES) {
    return { error: `A new room can have up to ${MAX_NEW_TABLES} tables. Add more later.` };
  }

  const tables: { name: string; grid: Grid }[] = [];
  for (const [i, raw] of names.entries()) {
    const name = raw.trim();
    if (!name) return { error: `Table ${i + 1} needs a name.` };
    const { grid, error } = readGrid(rows[i], columns[i]);
    if (!grid) return { error: `Table ${i + 1} ("${name}"): ${error ?? "Enter the rows and columns."}` };
    tables.push({ name, grid });
  }

  const clash = duplicateNames(names)[0];
  if (clash) {
    const [first, second] = clash.positions;
    return {
      error: `Tables ${first + 1} and ${second + 1} are both named "${clash.name}". Give each table its own name.`,
    };
  }
  return { tables };
}

/** Names used by more than one table, with the positions (from 0) of every table that has it. */
export function duplicateNames(names: string[]): { name: string; positions: number[] }[] {
  const byKey = new Map<string, number[]>();
  names.forEach((name, i) => {
    const key = tableNameKey(name);
    if (key) byKey.set(key, [...(byKey.get(key) ?? []), i]);
  });
  return [...byKey.values()]
    .filter((positions) => positions.length > 1)
    .map((positions) => ({ name: names[positions[0]].trim(), positions }));
}

/**
 * The name for the next table, following the last one: "Tent 2" → "Tent 3", "Bench A" →
 * "Bench B". Skips names already taken. Otherwise the next free "Table N".
 */
export function steppedName(names: string[]): string {
  const trimmed = names.map((n) => n.trim());
  const taken = new Set(trimmed.map(tableNameKey));
  const last = trimmed.at(-1) ?? "";

  const number = /^(.*?)(\d+)$/.exec(last);
  if (number && number[2].length <= 4) {
    const [, prefix, digits] = number;
    for (let n = Number(digits) + 1; n < 10_000; n++) {
      const name = `${prefix}${String(n).padStart(digits.length, "0")}`;
      if (!taken.has(tableNameKey(name))) return name;
    }
  }

  const letter = /^(.*\s)([A-Za-z])$/.exec(last);
  if (letter) {
    const [, prefix, char] = letter;
    const upper = char === char.toUpperCase();
    for (let code = char.toUpperCase().charCodeAt(0) + 1; code <= 90; code++) {
      const next = String.fromCharCode(code);
      const name = `${prefix}${upper ? next : next.toLowerCase()}`;
      if (!taken.has(tableNameKey(name))) return name;
    }
  }

  return nextTableName(trimmed);
}

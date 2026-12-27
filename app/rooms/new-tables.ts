// Used in the browser and on the server. No server-only imports.
import { nextTableName } from "./room-values";
import { type Grid, readGrid } from "./zone-labels";

/** The most tables one save takes, in the Add room form or a room's Add table form. */
export const MAX_NEW_TABLES = 20;

/** How two table names are compared: spaces at the ends and capitals don't count. */
export function tableNameKey(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Reads the new tables of the Add room or Add table form, in page order, from its repeated `tableName`, `rows`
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
  if (names.length === 0) return { error: "Add at least one table." };
  if (names.length > MAX_NEW_TABLES) {
    return { error: `Up to ${MAX_NEW_TABLES} tables can be added at once. Add more after saving.` };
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
 * Says which new tables have a name the room already has, all of them in one message, or
 * undefined if none do. Names match like the database's unique index: capitals don't count.
 */
export function roomClash(newNames: string[], roomNames: string[]): string | undefined {
  const taken = new Set(roomNames.map(tableNameKey));
  const clashes = newNames
    .map((name, i) => ({ name: name.trim(), i }))
    .filter(({ name }) => taken.has(tableNameKey(name)));
  if (clashes.length === 0) return undefined;
  const items = clashes.map(({ name, i }) => `"${name}" (new table ${i + 1})`);
  const list = items.length === 1 ? items[0] : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
  const tables = items.length === 1 ? "a table" : "tables";
  return `This room already has ${tables} named ${list}. Give each new table its own name. Nothing was saved.`;
}

/**
 * The order rooms show in, and tables on a room: the order they were added, then by name, Bench 2
 * before Bench 10. Tables saved together before T93, and rooms from an import before T75, have the
 * same time, so the name decides (T219).
 */
export function byAddedOrder(
  a: { name: string; createdAt: Date },
  b: { name: string; createdAt: Date },
): number {
  return (
    a.createdAt.getTime() - b.createdAt.getTime() ||
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
  );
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

/** The names for `count` new tables after `names`, each stepped on from the one before it (steppedName). */
export function steppedNames(names: string[], count: number): string[] {
  const all = [...names];
  const added: string[] = [];
  for (let i = 0; i < count; i++) {
    const name = steppedName(all);
    all.push(name);
    added.push(name);
  }
  return added;
}

/**
 * Reads the "How many tables?" box as typed: the number of tables, capped at MAX_NEW_TABLES with a
 * note, or an error. Empty is neither: the grower is still typing.
 */
export function readTableCount(raw: string): { count?: number; note?: string; error?: string } {
  const text = raw.trim();
  if (!text) return {};
  if (!/^\d+$/.test(text) || Number(text) < 1) {
    return { error: `Type a whole number from 1 to ${MAX_NEW_TABLES}.` };
  }
  const count = Number(text);
  if (count > MAX_NEW_TABLES) {
    return {
      count: MAX_NEW_TABLES,
      note: `${MAX_NEW_TABLES} tables is the most one save takes. Add the rest after saving.`,
    };
  }
  return { count };
}

/** The grid a new table copies from the table above it, or `fallback` if that one's rows or columns are wrong. */
export function copiedGrid(
  rows: string | undefined,
  columns: string | undefined,
  fallback?: { rows: string; columns: string },
): { rows: string; columns: string } | undefined {
  if (rows !== undefined && columns !== undefined && readGrid(rows, columns).grid) {
    return { rows, columns };
  }
  return fallback;
}

/**
 * The line above Save, e.g. "Adds Bench 5 to Bench 10: 6 tables, 48 zones.", so a wrong start or a
 * typo in rows is caught before saving. Undefined for one table, or while a name or grid is wrong,
 * since each table already says what's wrong with it.
 */
export function newTablesSummary(names: string[], rows: string[], columns: string[]): string | undefined {
  if (names.length < 2 || rows.length !== names.length || columns.length !== names.length) return undefined;
  let zones = 0;
  for (const [i, name] of names.entries()) {
    const { grid } = readGrid(rows[i], columns[i]);
    if (!grid || !name.trim()) return undefined;
    zones += grid.rows * grid.columns;
  }
  return `Adds ${names[0].trim()} to ${names.at(-1)!.trim()}: ${names.length} tables, ${zones} zones.`;
}

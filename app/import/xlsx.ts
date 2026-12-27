// Reads the cells of an .xlsx file, for the Import page (T75). Server-side only: it's built on
// node:zlib, so it needs no dependency. Only what a spreadsheet export needs: no styles, merged cells
// or formulas, just each cell's value (a formula's last result). Pure, so it's tested without files.
import { inflateRawSync } from "node:zlib";

export type CellValue = string | number | boolean | null;

export type Workbook = {
  /** Each sheet's cells by row, from row 1 and column A. Missing cells are null. */
  sheets: Map<string, CellValue[][]>;
  /** Dates count from 1904 instead of 1900 (an old Mac setting). */
  date1904: boolean;
  /** Sheets with something typed past MAX_ROWS or MAX_COLUMNS, and the first such cell. */
  tooFar?: Map<string, string>;
};

/** The most a file may hold once it's unzipped, so a small file can't fill the server's memory. */
export const MAX_UNZIPPED = 20 * 1024 * 1024;
export const MAX_ROWS = 2000;
export const MAX_COLUMNS = 60;

/** The files in a zip, by name. Throws if it isn't a zip this can read. */
export function unzip(zip: Buffer): Map<string, Buffer> {
  // The end of central directory record is in the last 22 bytes, plus up to 65535 of comment.
  let end = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 65535); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error("This isn't an .xlsx file (no zip directory found).");
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  if (count === 0xffff || at === 0xffffffff) throw new Error("This .xlsx file is too large to read.");

  const files = new Map<string, Buffer>();
  let left = MAX_UNZIPPED;
  for (let n = 0; n < count; n++) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error("This .xlsx file is damaged.");
    const method = zip.readUInt16LE(at + 10);
    // Sizes come from the central directory: a local header can have 0 when a data descriptor follows.
    const compressed = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const extraLength = zip.readUInt16LE(at + 30);
    const commentLength = zip.readUInt16LE(at + 32);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString("utf8", at + 46, at + 46 + nameLength);
    at += 46 + nameLength + extraLength + commentLength;

    if (zip.readUInt32LE(local) !== 0x04034b50) throw new Error("This .xlsx file is damaged.");
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const data = zip.subarray(start, start + compressed);
    if (method !== 0 && method !== 8) throw new Error(`This .xlsx file uses a compression this can't read (${method}).`);
    let unzipped: Buffer;
    try {
      unzipped = method === 0 ? Buffer.from(data) : inflateRawSync(data, { maxOutputLength: Math.max(1, left) });
    } catch (err) {
      const isTooBig = (err as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE";
      throw new Error(isTooBig ? "This .xlsx file is too large to read." : "This .xlsx file is damaged.");
    }
    left -= unzipped.length;
    if (left < 0) throw new Error("This .xlsx file is too large to read.");
    files.set(name, unzipped);
  }
  return files;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** Decodes XML text: &amp; and the like, and Excel's _x000D_ escapes. */
export function xmlText(text: string): string {
  return text
    .replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
      e[0] === "#"
        ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
        : ENTITIES[e.toLowerCase()],
    )
    .replace(/_x([0-9a-f]{4})_/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

function attribute(tag: string, name: string): string | undefined {
  const match = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag);
  return match ? xmlText(match[1]) : undefined;
}

/** The text of a shared or inline string: every <t>, so rich text runs are joined. */
function stringText(xml: string): string {
  const withoutPhonetic = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  let text = "";
  for (const m of withoutPhonetic.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)) {
    text += xmlText(m[1] ?? "");
  }
  return text;
}

/** Column letters to a 0-based index: A is 0, Z is 25, AA is 26. */
export function columnIndex(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function readSheet(xml: string, shared: string[]): { rows: CellValue[][]; tooFar?: string } {
  const rows: CellValue[][] = [];
  let tooFar: string | undefined;
  for (const m of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const attrs = m[1];
    const inner = m[2] ?? "";
    // Blank cells are left out of the file, so each cell is placed by its own address.
    const ref = attribute(attrs, "r");
    const at = ref && /^([A-Z]+)(\d+)$/i.exec(ref);
    if (!at) throw new Error("A cell in this .xlsx file has no address.");
    const type = attribute(attrs, "t") ?? "n";
    const v = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(inner)?.[1];

    let value: CellValue = null;
    if (type === "inlineStr") value = stringText(/<is>([\s\S]*?)<\/is>/.exec(inner)?.[1] ?? "");
    else if (v === undefined) value = null;
    else if (type === "s") value = shared[Number(v)] ?? null;
    else if (type === "str") value = xmlText(v);
    else if (type === "b") value = v.trim() === "1";
    else if (type === "e") value = xmlText(v); // an error like #N/A, so the import can say so
    else value = Number(v);
    if (value === "") value = null;

    const row = Number(at[2]) - 1;
    const column = columnIndex(at[1]);
    // An empty cell that only has a color or a border says nothing.
    if (value === null) continue;
    if (row >= MAX_ROWS || column >= MAX_COLUMNS) {
      tooFar ??= ref!;
      continue;
    }
    while (rows.length <= row) rows.push([]);
    while (rows[row].length < column) rows[row].push(null);
    rows[row][column] = value;
  }
  return { rows, tooFar };
}

/** Reads every sheet of an .xlsx file. */
export function readXlsx(file: Buffer): Workbook {
  const files = unzip(file);
  const read = (name: string) => files.get(name)?.toString("utf8");

  const workbook = read("xl/workbook.xml");
  if (!workbook) throw new Error("This isn't an .xlsx file (no workbook inside).");
  const workbookPr = /<workbookPr\b[^>]*>/.exec(workbook)?.[0] ?? "";
  const flag = attribute(workbookPr, "date1904");
  const date1904 = flag === "1" || flag === "true";

  const targets = new Map<string, string>();
  for (const m of (read("xl/_rels/workbook.xml.rels") ?? "").matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attribute(m[0], "Id");
    const target = attribute(m[0], "Target");
    if (id && target) {
      targets.set(id, target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`);
    }
  }

  const shared: string[] = [];
  for (const m of (read("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)) {
    shared.push(stringText(m[1] ?? ""));
  }

  const sheets = new Map<string, CellValue[][]>();
  const tooFar = new Map<string, string>();
  for (const m of workbook.matchAll(/<sheet\b[^>]*>/g)) {
    const name = attribute(m[0], "name");
    const id = attribute(m[0], "r:id");
    const path = id && targets.get(id);
    const xml = path && read(path);
    if (!name || !xml) continue;
    const sheet = readSheet(xml, shared);
    sheets.set(name, sheet.rows);
    if (sheet.tooFar) tooFar.set(name, sheet.tooFar);
  }
  return { sheets, date1904, tooFar };
}

/** The day, unless the calendar doesn't have it, e.g. February 31. */
function realDay(day: string): string | undefined {
  const time = Date.parse(`${day}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(day) ? day : undefined;
}

/** A date cell as YYYY-MM-DD: a spreadsheet serial number, or text like 2026-10-20. */
export function cellDay(value: CellValue, date1904: boolean): string | undefined {
  if (typeof value === "number" && value > 0 && value < 3_000_000) {
    // Day 0 is Dec 30, 1899 (Excel's 1900 leap year bug included), or Jan 1, 1904.
    const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
    return new Date(epoch + Math.floor(value) * 86_400_000).toISOString().slice(0, 10);
  }
  if (typeof value === "string") {
    const text = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return realDay(text);
    const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
    if (us) return realDay(`${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`);
  }
  return undefined;
}

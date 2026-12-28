// Turns an entry sheet into what the Import page saves (T75, save-import.ts), or a list of every
// problem. Pure, so it's tested without a database. Every rule the app already has
// comes from the app's own code: the strain and pheno checks, the grid, the stages and the dates of
// a batch that's already growing (firstEvents, the same as the Add batch form).
import { addDays } from "../today/due-tasks";
import { dayIn, pickedTime } from "../batches/event-time";
import { formatCalendarDay } from "../batches/format-day";
import { daysBetween, isUnknownStart } from "../batches/day-counter";
import {
  CURRENT_STAGES,
  type CurrentStage,
  MAX_DAYS_AGO,
  type ExistingEvent,
  type StepDate,
  type StepDates,
  type StepField,
  startMovedBack,
} from "../batches/existing-steps";
import { firstEvents } from "../batches/first-events";
import { MAX_PLANT_COUNT } from "../batches/limits";
import { type Grid, readGrid, zoneLabels } from "../rooms/zone-labels";
import { FAR_ABOVE, numberList, phenoNumberError, phenoRange } from "../strains/pheno-range";
import {
  checkPhenoRows,
  checkStrainFields,
  type PhenoRow,
  type StrainFields,
} from "../strains/strain-checks";
import type { TimeColumns } from "../strains/flower-time";
import { isOrigin, type Origin } from "../../db/origins";
import { isRoomType, ROOM_TYPE_CHOICES, type RoomType } from "../../db/room-types";
import { cellDay, type CellValue, type Workbook } from "./xlsx";

export type PlannedTable = { name: string; grid: Grid };
export type PlannedRoom = { name: string; type: RoomType; tables: PlannedTable[] };
export type PlannedStrain = StrainFields & TimeColumns & { nicknames: string[]; phenoRows: PhenoRow[] };
export type PlannedBatch = {
  /** The row on the Batches tab, for messages. */
  row: number;
  label: string;
  strain: string;
  phenoNumber: number;
  /**
   * Pop seeds makes the pheno, and Add batch uses one from the Strains tab or a Pop seeds row. Auto,
   * from a sheet that doesn't say, makes the pheno if there isn't one yet.
   */
  enterWith: "add" | "pop" | "auto";
  plantCount: number;
  isMother: boolean;
  /** The row of the batch it was cut from (T273). */
  motherRow?: number;
  room: string;
  table: string;
  zone: string;
  stage: CurrentStage;
  origin: Origin;
  /** Batches with the same key share a seed_pop_id, like one Pop seeds form. */
  seedPop?: string;
  events: ExistingEvent[];
};
export type SeedPop = { key: string; name: string; strain: string; rows: number[] };
export type Counts = {
  rooms: number;
  tables: number;
  zones: number;
  strains: number;
  phenos: number;
  batches: number;
  plants: number;
  mothers: number;
};
export type ImportPlan = {
  rooms: PlannedRoom[];
  strains: PlannedStrain[];
  batches: PlannedBatch[];
  seedPops: SeedPop[];
  counts: Counts & { events: number; estimated: number };
  /** What the sheet's Totals tab says, if it has one. */
  totals: Partial<Counts>;
};
/** The most one import takes, so it's saved in one go. */
export const MAX_IMPORT = { tables: 200, zones: 5000, strains: 300, batches: 1000 };

export type Clock = { today: string; timeZone: string };

/** A name to match by: trimmed, spaces collapsed, capitals ignored. */
export function nameKey(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

/** A header without what's in brackets, e.g. "Rows (letters)" is "rows". */
function headerKey(value: CellValue): string {
  return nameKey(String(value ?? "").replace(/\([^)]*\)/g, ""));
}

function text(value: CellValue): string {
  return value === null ? "" : String(value).trim();
}

/** What a spreadsheet shows for a formula that failed. */
const SHEET_ERROR = /^#(?:N\/A|VALUE!|REF!|DIV\/0!|NAME\?|NUM!|NULL!|SPILL!|CALC!|ERROR!)$/i;

/** "a, b and c". */
export function andList(items: string[]): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

type SheetRow = { row: number; get: (column: string) => CellValue };

/**
 * A tab's rows, found by their headers on row 1, without blank rows and EXAMPLE rows, which go in
 * `skipped`. Undefined, with problems, if the tab or a header is missing. An `optional` column that
 * isn't there reads as empty.
 */
function readTab(
  wb: Workbook,
  tab: string,
  { columns, optional = [] }: { columns: string[]; optional?: string[] },
  problems: string[],
  skipped: string[],
  warnings: string[],
): SheetRow[] | undefined {
  const name = [...wb.sheets.keys()].find((n) => nameKey(n) === nameKey(tab));
  const rows = name === undefined ? undefined : wb.sheets.get(name);
  if (!rows) {
    problems.push(`There's no ${tab} tab.`);
    return undefined;
  }
  // Never cut off without saying so.
  const tooFar = wb.tooFar?.get(name!);
  if (tooFar) problems.push(`The ${tab} tab has something in ${tooFar}, which is too far out to read. Clear it.`);
  // A gap in the row is undefined, which map would skip.
  const headers = Array.from(rows[0] ?? [], (h) => headerKey(h ?? null));
  const index = new Map<string, number>();
  let missing = false;
  for (const column of [...columns, ...optional]) {
    const at = headers.indexOf(column);
    if (at < 0 && !optional.includes(column)) {
      problems.push(`The ${tab} tab has no "${column}" column on row 1.`);
      missing = true;
    }
    index.set(column, at);
  }
  if (missing) return undefined;

  const read = new Set(index.values());
  const unread = new Set<number>();
  const out: SheetRow[] = [];
  rows.slice(1).forEach((cells, i) => {
    if (cells.every((c) => text(c) === "")) return;
    if (/^example\b/i.test(text(cells[0] ?? null))) {
      skipped.push(`${tab} row ${i + 2} (${text(cells[0])})`);
      return;
    }
    cells.forEach((c, at) => {
      if (text(c) === "") return;
      if (!read.has(at)) unread.add(at);
      else if (SHEET_ERROR.test(text(c))) {
        // Never read as blank: a date would be saved as unknown.
        problems.push(`${tab} row ${i + 2}: "${text(rows[0][at])}" shows ${text(c)}, a mistake in a formula. Type the value.`);
      }
    });
    out.push({ row: i + 2, get: (column) => cells[index.get(column)!] ?? null });
  });
  for (const at of unread) {
    const header = text(rows[0]?.[at] ?? null);
    warnings.push(
      header
        ? `The ${tab} tab's "${header}" column isn't one the import reads, so nothing in it goes in.`
        : `The ${tab} tab has a column with no name on row 1, so nothing in it goes in.`,
    );
  }
  return out;
}

/** Yes, No, or blank (No). Undefined if it's something else. */
function yesNo(value: CellValue): boolean | undefined {
  if (typeof value === "boolean") return value;
  const t = nameKey(text(value));
  if (t === "yes" || t === "true") return true;
  if (t === "no" || t === "false" || t === "") return false;
  return undefined;
}

/** Numbers and ranges like "1-30, 35" or "1 to 30", as typed numbers, or an error. */
export function readNumberList(value: CellValue): string[] | string {
  const out: string[] = [];
  for (const part of text(value).replace(/\s*(?:-|–|—|\bto\b)\s*/gi, "-").split(/[,;\s]+/).filter(Boolean)) {
    const range = /^#?(\d+)-#?(\d+)$/.exec(part);
    if (!range) {
      out.push(part);
      continue;
    }
    const [from, to] = [Number(range[1]), Number(range[2])];
    const numbers = phenoRange(from, to - from + 1);
    if (typeof numbers === "string") return `"${part}": ${numbers}`;
    out.push(...numbers.map(String));
  }
  return out;
}

const ROOM_COLUMNS = ["room", "room type", "table", "rows", "columns"];
const STRAIN_COLUMNS = ["strain", "breeder", "came from"];
const OPTIONAL_STRAIN_COLUMNS = [
  "cross",
  "autoflower",
  "pheno numbers",
  "keepers",
  "nicknames",
  "outside cuts",
  "males",
  "females",
  "flowering time",
  // Only on the first grow's sheet (T14), which said how each pheno was to be typed in by hand.
  "pheno numbers you add by hand",
  "how many phenos by hand",
  "phenos go in with",
];
const DATE_COLUMNS: Record<StepField, [string, string, string]> = {
  start: ["start date", "start is", "start date"],
  rooted: ["rooted date", "rooted is", "rooted date"],
  to_veg: ["to-veg date", "to-veg is", "to-veg date"],
  flower: ["flip date", "flip is", "flip date"],
  // Only for plants that are drying (T233).
  harvest: ["harvest date", "harvest is", "harvest date"],
  zone: ["in this zone since", "zone date is", "zone date"],
};
const BATCH_COLUMNS = [
  "label",
  "strain",
  "pheno #",
  "plants",
  "room",
  "table",
  "zone",
  "stage now",
  "seed or clone",
  ...Object.entries(DATE_COLUMNS).flatMap(([field, [date, is]]) => (field === "harvest" ? [] : [date, is])),
];
const OPTIONAL_BATCH_COLUMNS = ["harvest date", "harvest is", "mother", "mother since", "cut from", "sown together", "enter with"];
const TOTAL_COLUMNS = ["what", "from this sheet"];
const TOTALS: [string, keyof Counts][] = [
  ["rooms", "rooms"],
  ["tables", "tables"],
  ["zones", "zones"],
  ["strains", "strains"],
  ["phenos", "phenos"],
  ["batches", "batches"],
  ["plants", "plants"],
  ["mother", "mothers"],
];

function readRooms(rows: SheetRow[], problems: string[]): Map<string, PlannedRoom> {
  const rooms = new Map<string, PlannedRoom>();
  for (const r of rows) {
    const at = `Rooms row ${r.row}`;
    const name = text(r.get("room"));
    const typeText = nameKey(text(r.get("room type")));
    const tableName = text(r.get("table"));
    if (!name) problems.push(`${at}: the room name is missing.`);
    if (!isRoomType(typeText)) problems.push(`${at}: pick a room type: ${ROOM_TYPE_CHOICES}.`);
    if (!tableName) problems.push(`${at}: the table name is missing.`);
    const { grid, error } = readGrid(text(r.get("rows")), text(r.get("columns")));
    if (!grid) problems.push(`${at}: ${error ?? "Enter the rows and columns."}`);
    if (!name || !isRoomType(typeText) || !tableName || !grid) continue;

    let room = rooms.get(nameKey(name));
    if (!room) {
      room = { name, type: typeText, tables: [] };
      rooms.set(nameKey(name), room);
    } else if (room.type !== typeText) {
      problems.push(`${at}: ${name} is a ${room.type} room on an earlier row.`);
    }
    if (room.tables.some((t) => nameKey(t.name) === nameKey(tableName))) {
      problems.push(`${at}: ${name} already has a table named "${tableName}".`);
      continue;
    }
    room.tables.push({ name: tableName, grid });
  }
  return rooms;
}

type StrainRow = PlannedStrain & {
  row: number;
  goesInWith?: "add" | "pop" | "both";
  /** Checked once every batch is read, since a batch can make its pheno. */
  keepers: Set<number>;
  marks: Marks;
};

/** Pheno numbers typed in a list of their own (T231). Undefined for the ones left empty. */
type Marks = Record<"outside cuts" | "males" | "females", Set<number>>;
const MARK_NAMES = { "outside cuts": "outside cut", males: "male", females: "female" } as const;
const MARKS = Object.keys(MARK_NAMES) as (keyof Marks)[];

function readStrains(rows: SheetRow[], problems: string[]): Map<string, StrainRow> {
  const strains = new Map<string, StrainRow>();
  for (const r of rows) {
    const at = `Strains row ${r.row}`;
    const isAutoflower = yesNo(r.get("autoflower"));
    if (isAutoflower === undefined) problems.push(`${at}: Autoflower must be Yes or No.`);
    const fields = checkStrainFields({
      name: text(r.get("strain")),
      breeder: text(r.get("breeder")),
      cross: text(r.get("cross")),
      origin: nameKey(text(r.get("came from"))),
      isAutoflower: isAutoflower ?? false,
      nicknames: text(r.get("nicknames")),
      flowerTime: text(r.get("flowering time")),
    });
    if (fields.error !== undefined) {
      problems.push(`${at}: ${fields.error}`);
      continue;
    }

    const numbers = readNumberList(r.get("pheno numbers") ?? r.get("pheno numbers you add by hand"));
    const keepers = readNumberList(r.get("keepers"));
    if (typeof numbers === "string") problems.push(`${at}: pheno numbers ${numbers}`);
    if (typeof keepers === "string") problems.push(`${at}: keepers ${keepers}`);
    if (typeof numbers === "string" || typeof keepers === "string") continue;
    const badKeeper = keepers.find((k) => !/^#?\d+$/.test(k));
    if (badKeeper) {
      problems.push(`${at}: keepers: "${badKeeper}" isn't a pheno number.`);
      continue;
    }
    const keeperSet = new Set(keepers.map((k) => Number(k.replace("#", ""))));
    const marks = {} as Marks;
    let isMarkWrong = false;
    for (const mark of MARKS) {
      const list = readNumberList(r.get(mark));
      const bad = typeof list === "string" ? list : list.find((k) => !/^#?\d+$/.test(k));
      if (bad !== undefined) {
        problems.push(`${at}: ${mark}: ${typeof list === "string" ? bad : `"${bad}" isn't a pheno number.`}`);
        isMarkWrong = true;
      }
      marks[mark] = new Set(typeof list === "string" ? [] : list.map((k) => Number(k.replace("#", ""))));
    }
    if (isMarkWrong) continue;
    const both = [...marks.males].find((n) => marks.females.has(n));
    if (both !== undefined) {
      problems.push(`${at}: #${both} is under both Males and Females.`);
      continue;
    }
    if (marks["outside cuts"].size > 0 && fields.origin === "clone") {
      problems.push(`${at}: Outside cuts is only for a strain that came from seed. On this one every pheno is a cut already.`);
      continue;
    }
    const checked = checkPhenoRows(numbers.map((raw) => ({ raw, isKeeper: keeperSet.has(Number(raw.replace("#", ""))) })));
    if (checked.error !== undefined) {
      problems.push(`${at}: ${checked.error}`);
      continue;
    }
    const howManyText = text(r.get("how many phenos by hand"));
    if (howManyText !== "" && Number(howManyText) !== checked.phenoRows.length) {
      problems.push(
        `${at}: "How many phenos by hand" says ${howManyText}, but its pheno numbers list ${checked.phenoRows.length}.`,
      );
    }
    const goes = nameKey(text(r.get("phenos go in with")));
    const goesInWith = goes.startsWith("add")
      ? "add"
      : goes.startsWith("pop")
        ? "pop"
        : goes.startsWith("both")
          ? "both"
          : undefined;
    if (goesInWith === "pop" && checked.phenoRows.length > 0) {
      problems.push(`${at}: its phenos go in with Pop seeds, but it also lists pheno numbers by hand.`);
    }

    if (strains.has(nameKey(fields.name))) {
      problems.push(`${at}: ${fields.name} is on the Strains tab twice. Batches name a strain, so names must differ.`);
      continue;
    }
    strains.set(nameKey(fields.name), { ...fields, phenoRows: checked.phenoRows, row: r.row, goesInWith, keepers: keeperSet, marks });
  }
  return strains;
}

/** What the grower knows about one step's date, or a problem. */
function stepDate(
  date: CellValue,
  is: CellValue,
  what: string,
  date1904: boolean,
  today: string,
): StepDate | string {
  const known = nameKey(text(is));
  const typed = text(date);
  const ago = /^(\d{1,4}) days? ago$/i.exec(typed);
  const day = ago ? addDays(today, -Number(ago[1])) : cellDay(date, date1904);
  if (typed && !day) return `the ${what} "${typed}" isn't a date.`;
  if (known === "unknown" || (!known && !typed)) {
    return typed ? `the ${what} has a date but says Unknown.` : { kind: "unknown" };
  }
  // A date with nothing beside it is exact, like a date picked in a form.
  if (known && known !== "exact" && known !== "guess") {
    return `say whether the ${what} is Exact, Guess or Unknown.`;
  }
  if (!day) return `the ${what} is ${known === "guess" ? "a Guess, so it needs a rough date" : "Exact but has no date"}.`;
  // Also a plain number, e.g. 21 for "21 days ago", which a spreadsheet reads as a day in 1900.
  if (daysBetween(day, today) > MAX_DAYS_AGO) {
    return `the ${what} "${typed}" reads as ${formatCalendarDay(day)}, more than 10 years ago. Type a date, e.g. ${today}.`;
  }
  if (day > today) return `the ${what} ${formatCalendarDay(day)} is in the future.`;
  // A guess is saved the way the form saves "about N days ago", with the same note.
  return known !== "guess" ? { kind: "date", day } : { kind: "ago", days: daysBetween(day, today) };
}

/** Which dates a batch in this stage can have. The forms only show these. */
function fitsStage(field: StepField, stage: CurrentStage, origin: Origin): boolean {
  if (field === "rooted") return origin === "clone";
  if (field === "to_veg") return stage === "Veg" || stage === "Flower" || stage === "Drying";
  if (field === "flower") return stage === "Flower" || stage === "Drying";
  if (field === "harvest") return stage === "Drying";
  return true;
}

/**
 * The import, worked out from the sheet. `skipped` names the EXAMPLE rows that were left out. `problems` lists everything that stops it; `warnings`
 * are worth a look but don't.
 */
export function planImport(
  wb: Workbook,
  { today, timeZone }: Clock,
): { plan?: ImportPlan; problems: string[]; warnings: string[]; skipped: string[] } {
  const problems: string[] = [];
  const warnings: string[] = [];
  const skipped: string[] = [];
  const roomRows = readTab(wb, "Rooms", { columns: ROOM_COLUMNS }, problems, skipped, warnings);
  const strainRows = readTab(
    wb,
    "Strains",
    { columns: STRAIN_COLUMNS, optional: OPTIONAL_STRAIN_COLUMNS },
    problems,
    skipped,
    warnings,
  );
  const batchRows = readTab(
    wb,
    "Batches",
    { columns: BATCH_COLUMNS, optional: OPTIONAL_BATCH_COLUMNS },
    problems,
    skipped,
    warnings,
  );
  // The blank sheet has no Totals tab, but one that's there has to add up.
  const hasTotals = [...wb.sheets.keys()].some((n) => nameKey(n) === "totals");
  const totalRows = hasTotals ? readTab(wb, "Totals", { columns: TOTAL_COLUMNS }, problems, skipped, []) : [];
  if (!roomRows || !strainRows || !batchRows || !totalRows) return { problems, warnings, skipped };
  for (const [tab, rows, most] of [
    ["Rooms", roomRows, MAX_IMPORT.tables],
    ["Strains", strainRows, MAX_IMPORT.strains],
    ["Batches", batchRows, MAX_IMPORT.batches],
  ] as const) {
    if (rows.length > most) problems.push(`The ${tab} tab has ${rows.length} rows. One import takes up to ${most}.`);
  }
  if (problems.length > 0) return { problems, warnings, skipped };
  if (batchRows.length === 0) problems.push("The Batches tab has no batches.");

  const rooms = readRooms(roomRows, problems);
  const strains = readStrains(strainRows, problems);

  const labels = new Map<string, number>();
  const popMade = new Map<string, Map<number, number>>(); // strain → pheno number → row
  const pops = new Map<string, SeedPop>();
  const popSown = new Map<string, { day: string; row: number }>();
  const batches: PlannedBatch[] = [];
  const cutFrom = new Map<PlannedBatch, string>();

  for (const r of batchRows) {
    const label = text(r.get("label"));
    const at = `Batches row ${r.row}${label ? ` (${label})` : ""}`;
    const before = problems.length;
    const problem = (message: string) => problems.push(`${at}: ${message}`);

    if (!label) problem("the label is missing.");
    const strainName = text(r.get("strain"));
    const strain = strains.get(nameKey(strainName));
    if (!strain) problem(strainName ? `the strain "${strainName}" isn't on the Strains tab.` : "the strain is missing.");

    const enterWith = nameKey(text(r.get("enter with")));
    const isPop = enterWith === "pop seeds";
    const isAuto = enterWith === "";
    if (!isPop && !isAuto && enterWith !== "add batch") problem("Enter with must be Add batch or Pop seeds.");

    const phenoText = text(r.get("pheno #"));
    const phenoNumber = /^#?\s*\d+$/.test(phenoText) ? Number(phenoText.replace("#", "")) : NaN;
    const phenoError = phenoText
      ? phenoNumberError(phenoNumber, phenoText)
      : "the pheno # is missing. No numbers? Use 1.";
    if (phenoError) problem(phenoError);

    // The same label is fine on another pheno, like in the app.
    if (label && strainName && !phenoError) {
      const key = `${nameKey(strainName)}|${phenoNumber}|${nameKey(label)}`;
      const other = labels.get(key);
      if (other) problem(`${strainName} #${phenoNumber} has the same label on row ${other}.`);
      else labels.set(key, r.row);
    }

    const plantCount = Number(text(r.get("plants")));
    if (!Number.isInteger(plantCount) || plantCount < 1 || plantCount > MAX_PLANT_COUNT) {
      problem(`Plants must be a whole number from 1 to ${MAX_PLANT_COUNT}.`);
    } else if (isPop && plantCount !== 1) {
      problem("a Pop seeds row is one seed, so Plants must be 1.");
    }
    const isMother = yesNo(r.get("mother"));
    if (isMother === undefined) problem("Mother must be Yes or No.");
    const since = text(r.get("mother since")) ? stepDate(r.get("mother since"), null, "mother since date", wb.date1904, today) : undefined;
    if (typeof since === "string") problem(since);
    else if (since && !isMother) problem("it has a Mother since date, but Mother isn't Yes.");
    const motherLabel = text(r.get("cut from"));

    const roomName = text(r.get("room"));
    const tableName = text(r.get("table"));
    const zone = text(r.get("zone")).toUpperCase();
    const room = rooms.get(nameKey(roomName));
    const table = room?.tables.find((t) => nameKey(t.name) === nameKey(tableName));
    if (!roomName) problem("the room is missing.");
    else if (!room) problem(`the room "${roomName}" isn't on the Rooms tab.`);
    if (!tableName) problem("the table is missing.");
    else if (room && !table) problem(`${room.name} has no table "${tableName}" on the Rooms tab.`);
    if (!zone) problem("the zone is missing.");
    else if (table) {
      const all = zoneLabels(table.grid).flat();
      if (!all.includes(zone)) {
        problem(`zone ${zone} isn't on ${room!.name} · ${table.name} (${all[0]} to ${all.at(-1)}).`);
      }
    }

    const stageText = nameKey(text(r.get("stage now")));
    const stage = CURRENT_STAGES.find((s) => s.toLowerCase() === stageText);
    if (!stage) problem(`Stage now must be one of ${CURRENT_STAGES.join(", ")}.`);
    const originText = nameKey(text(r.get("seed or clone")));
    const origin = isOrigin(originText) ? originText : undefined;
    if (!origin) problem("Seed or clone must be Seed or Clone.");
    if (isPop && origin && origin !== "seed") problem("a Pop seeds row is a seed, so it can't be a clone.");

    const popName = text(r.get("sown together"));
    if (motherLabel && origin === "seed") problem(`"Cut from" is only for clones, but this is from seed.`);
    if (popName && origin === "clone") problem(`"Sown together" is only for seed plants, but this is a clone.`);

    const dates = {} as StepDates;
    for (const [field, [dateColumn, isColumn, what]] of Object.entries(DATE_COLUMNS) as [
      StepField,
      [string, string, string],
    ][]) {
      const d = stepDate(r.get(dateColumn), r.get(isColumn), what, wb.date1904, today);
      if (typeof d === "string") problem(d);
      else if (d.kind !== "unknown" && stage && origin && !fitsStage(field, stage, origin)) {
        // The forms never ask for it, so it would be dropped without a word.
        problem(
          field === "rooted"
            ? "it has a rooted date, but it's from seed. Clear the date."
            : `it has a ${what}, but Stage now is ${stage}. Clear the date or fix the stage.`,
        );
      } else dates[field] = d;
    }

    // A seed pop is one strain sown on one day, like one Pop seeds form. Checked before the
    // other rows are left out, so a clash shows in the same run as the row's other problems.
    let seedPop: string | undefined;
    if (popName && strain && origin !== "clone") {
      seedPop = `name:${nameKey(popName)}`;
      const pop = pops.get(seedPop);
      const start = dates.start;
      const sown = start?.kind === "date" ? start.day : start?.kind === "ago" ? addDays(today, -start.days) : undefined;
      if (!pop) {
        pops.set(seedPop, { key: seedPop, name: popName, strain: strain.name, rows: [r.row] });
      } else if (nameKey(pop.strain) !== nameKey(strain.name)) {
        problem(`"${popName}" is ${pop.strain} on row ${pop.rows[0]}. One seed pop is one strain.`);
      } else {
        pop.rows.push(r.row);
      }
      // Unknown sown dates can share a pop; known ones must be the same day.
      const known = popSown.get(seedPop);
      if (sown && !known) popSown.set(seedPop, { day: sown, row: r.row });
      else if (sown && known && known.day !== sown) {
        problem(`"${popName}" was sown on ${formatCalendarDay(known.day)} on row ${known.row}, but this row says ${formatCalendarDay(sown)}. One seed pop is sown on one day.`);
      }
    }

    // Where the pheno comes from: the Strains tab, or this row if it's a Pop seeds row.
    if (strain && !phenoError) {
      const name = `${strain.name} #${phenoNumber}`;
      const isListed = strain.phenoRows.some((p) => p.number === phenoNumber);
      if (isPop) {
        const made = popMade.get(nameKey(strain.name)) ?? new Map<number, number>();
        popMade.set(nameKey(strain.name), made);
        if (strain.goesInWith === "add") problem(`${strain.name}'s phenos go in with Add phenos, not Pop seeds.`);
        if (isListed) problem(`${name} is on the Strains tab, but a Pop seeds row makes a new pheno.`);
        else if (made.has(phenoNumber)) problem(`row ${made.get(phenoNumber)} already pops ${name}.`);
        else made.set(phenoNumber, r.row);
      } else if (isAuto && !isListed) {
        const made = popMade.get(nameKey(strain.name)) ?? new Map<number, number>();
        popMade.set(nameKey(strain.name), made);
        if (!made.has(phenoNumber)) made.set(phenoNumber, r.row);
      }
    }

    if (problems.length > before || !strain || !stage || !origin || !room || !table) continue;

    const first = firstEvents({
      steps: { kind: "existing", stage, dates },
      origin,
      isAutoflower: strain.isAutoflower,
      timeZone,
    });
    if (first.error !== undefined) {
      problem(first.error);
      continue;
    }

    if (!popName && isPop) {
      // One Pop seeds form always makes a pop, also of one seed.
      seedPop = `row:${r.row}`;
      pops.set(seedPop, { key: seedPop, name: `row ${r.row}`, strain: strain.name, rows: [r.row] });
    }

    const motherEvents: ExistingEvent[] = [];
    if (typeof since === "object" && since.kind === "date") {
      const start = first.events[0];
      const at = pickedTime(since.day, timeZone);
      const isBefore = since.day < dayIn(timeZone, start.occurredAt);
      if (at.error !== undefined || (isBefore && !start.isEstimated)) {
        problem("it was a mother before it started. Check the Mother since date.");
        continue;
      }
      // A guessed or unknown start goes to just before it, like in the forms.
      if (isBefore) {
        const moved = startMovedBack(start, first.events[1], at.occurredAt, timeZone);
        first.events.splice(0, moved.length, ...moved);
      }
      motherEvents.push({ type: "mother_start", occurredAt: at.occurredAt, isEstimated: false, notes: null });
    }

    batches.push({
      row: r.row,
      label,
      strain: strain.name,
      phenoNumber,
      enterWith: isPop ? "pop" : isAuto ? "auto" : "add",
      plantCount,
      isMother: isMother ?? false,
      room: room.name,
      table: table.name,
      zone,
      stage,
      origin,
      seedPop,
      events: [...first.events, ...motherEvents],
    });
    if (motherLabel) cutFrom.set(batches.at(-1)!, motherLabel);
  }

  // After every row, since a mother can be further down. Clones are the same plant, so the same pheno.
  for (const [b, label] of cutFrom) {
    const mother = batches.find((m) => m !== b && nameKey(m.label) === nameKey(label) && nameKey(m.strain) === nameKey(b.strain) && m.phenoNumber === b.phenoNumber);
    if (mother) b.motherRow = mother.row;
    // One that can't be read has its own problem.
    else if (problems.length === 0) problems.push(`Batches row ${b.row} (${b.label}): no ${b.strain} #${b.phenoNumber} on this tab has the label "${label}" from Cut from.`);
  }
  for (const b of cutFrom.keys()) {
    const seen = new Set<number>();
    for (let row: number | undefined = b.row; row !== undefined; row = batches.find((o) => o.row === row)?.motherRow) {
      if (seen.has(row)) {
        problems.push(`Batches row ${b.row} (${b.label}): it can't be cut from its own clones.`);
        break;
      }
      seen.add(row);
    }
  }

  // Add batch rows need a pheno that's listed or popped. Checked after every row, since a pop can
  // come after the clones cut from it.
  for (const b of batches) {
    const strain = strains.get(nameKey(b.strain))!;
    const popped = popMade.get(nameKey(b.strain));
    if (b.enterWith !== "add") continue;
    if (!strain.phenoRows.some((p) => p.number === b.phenoNumber) && !popped?.has(b.phenoNumber)) {
      problems.push(
        `Batches row ${b.row} (${b.label}): ${b.strain} #${b.phenoNumber} isn't on the Strains tab or made by a Pop seeds row.`,
      );
    }
  }

  for (const s of strains.values()) {
    const popped = popMade.get(nameKey(s.name));
    for (const k of s.keepers) {
      if (!s.phenoRows.some((p) => p.number === k) && !popped?.has(k)) {
        problems.push(`Strains row ${s.row}: keeper #${k} isn't one of its phenos or on the Batches tab.`);
      }
    }
  }

  for (const s of strains.values()) {
    for (const mark of MARKS) {
      for (const n of s.marks[mark]) {
        if (!s.phenoRows.some((p) => p.number === n) && !popMade.get(nameKey(s.name))?.has(n)) {
          problems.push(`Strains row ${s.row}: ${MARK_NAMES[mark]} #${n} isn't one of its phenos or on the Batches tab.`);
        }
      }
    }
    // A cut that was bought is never one that was popped here.
    const popped = batches.find((b) => nameKey(b.strain) === nameKey(s.name) && b.origin === "seed" && s.marks["outside cuts"].has(b.phenoNumber));
    if (popped) problems.push(`Strains row ${s.row}: #${popped.phenoNumber} is an outside cut, but row ${popped.row} on the Batches tab says it's from seed.`);
  }

  const plannedStrains: PlannedStrain[] = [...strains.values()].map((s) => ({
    name: s.name,
    breeder: s.breeder,
    cross: s.cross,
    origin: s.origin,
    isAutoflower: s.isAutoflower,
    nicknames: s.nicknames,
    flowerDaysMin: s.flowerDaysMin,
    flowerDaysMax: s.flowerDaysMax,
    flowerDaysFromSeed: s.flowerDaysFromSeed,
    phenoRows: [
      ...s.phenoRows,
      ...[...(popMade.get(nameKey(s.name))?.keys() ?? [])].map((number) => ({
        number,
        isKeeper: s.keepers.has(number),
      })),
    ]
      .sort((a, b) => a.number - b.number)
      .map((p) => ({
        ...p,
        ...(s.marks["outside cuts"].has(p.number) && { isCut: true }),
        ...(s.marks.males.has(p.number) && { sex: "male" as const }),
        ...(s.marks.females.has(p.number) && { sex: "female" as const }),
      })),
  }));

  const counts = {
    rooms: rooms.size,
    tables: [...rooms.values()].reduce((n, r) => n + r.tables.length, 0),
    zones: [...rooms.values()].reduce(
      (n, r) => n + r.tables.reduce((m, t) => m + t.grid.rows * t.grid.columns, 0),
      0,
    ),
    strains: plannedStrains.length,
    phenos: plannedStrains.reduce((n, s) => n + s.phenoRows.length, 0),
    batches: batches.length,
    plants: batches.reduce((n, b) => n + b.plantCount, 0),
    mothers: batches.filter((b) => b.isMother).length,
    events: batches.reduce((n, b) => n + b.events.length, 0),
    estimated: batches.reduce((n, b) => n + b.events.filter((e) => e.isEstimated).length, 0),
  };

  if (counts.zones > MAX_IMPORT.zones) {
    problems.push(`The Rooms tab makes ${counts.zones} zones. One import takes up to ${MAX_IMPORT.zones}.`);
  }

  // The expected counts come from the sheet's own Totals tab, if it has one.
  const totals: Partial<Counts> = {};
  for (const r of totalRows) {
    const what = nameKey(text(r.get("what")));
    const hit = TOTALS.find(([prefix]) => what.startsWith(prefix));
    if (!hit) continue;
    if (totals[hit[1]] !== undefined) {
      problems.push(`The Totals tab has ${hit[1]} on more than one row.`);
      continue;
    }
    const value = Number(text(r.get("from this sheet")));
    if (Number.isFinite(value)) totals[hit[1]] = value;
  }
  if (hasTotals && problems.length === 0) {
    for (const [, key] of TOTALS) {
      if (totals[key] === undefined) problems.push(`The Totals tab has no number for ${key}.`);
      else if (totals[key] !== counts[key]) {
        problems.push(`The Totals tab says ${totals[key]} ${key}, but the other tabs make ${counts[key]}.`);
      }
    }
  }

  warnings.push(...duplicateWarnings(batches), ...phenoWarnings(plannedStrains, batches, timeZone));
  if (problems.length > 0) return { problems, warnings, skipped };
  return {
    plan: { rooms: [...rooms.values()], strains: plannedStrains, batches, seedPops: [...pops.values()], counts, totals },
    problems,
    warnings,
    skipped,
  };
}

/**
 * Rows of the same pheno, stage and zone, which are probably one batch typed twice (T197). The same
 * rule as Add existing batch (duplicateExisting in same-day-cuts.ts). Never a problem: a pheno can
 * really have two batches in one zone.
 */
function duplicateWarnings(batches: PlannedBatch[]): string[] {
  const same = new Map<string, PlannedBatch[]>();
  for (const b of batches) {
    const key = [nameKey(b.strain), b.phenoNumber, b.stage, nameKey(b.room), nameKey(b.table), b.zone].join("|");
    same.set(key, [...(same.get(key) ?? []), b]);
  }
  return [...same.values()]
    .filter((rows) => rows.length > 1)
    .map((rows) => {
      const [b] = rows;
      const list = andList(rows.map((r) => `row ${r.row} (${r.label})`));
      return `Batches ${list} are ${rows.length === 2 ? "both" : "all"} ${b.strain} #${b.phenoNumber}, in ${b.stage.toLowerCase()}, in ${b.room} · ${b.table} · ${b.zone}. Is it one batch typed twice?`;
    });
}

/**
 * Worth a look: phenos with no batch, a number far past the others, which seed pops would go on
 * after, and a clone cut after its seed plant flipped.
 */
function phenoWarnings(strains: PlannedStrain[], batches: PlannedBatch[], timeZone: string): string[] {
  const warnings: string[] = [];
  const day = (b: PlannedBatch, types: string[]) => {
    const e = b.events.find((x) => types.includes(x.type));
    return e && !isUnknownStart(e) ? dayIn(timeZone, e.occurredAt) : undefined;
  };
  for (const s of strains) {
    const mine = batches.filter((b) => nameKey(b.strain) === nameKey(s.name));
    const numbers = s.phenoRows.map((p) => p.number);
    const unused = numbers.filter((n) => !mine.some((b) => b.phenoNumber === n));
    if (numbers.length === 0) warnings.push(`${s.name} has no phenos and no batch.`);
    else if (unused.length > 0) {
      warnings.push(`${s.name} ${numberList(unused)} ${unused.length === 1 ? "has" : "have"} no batch.`);
    }
    const far = numbers.find((n, i) => n > (numbers[i - 1] ?? 0) + FAR_ABOVE);
    if (s.origin === "seed" && far !== undefined && !s.phenoRows.some((p) => p.number === far && p.isCut)) {
      warnings.push(
        `${s.name} #${far} is far past its other numbers, and seed pops go on after the highest one. If it's a cut you got from someone, put its number under Outside cuts.`,
      );
    }
    // One line per pheno: with no hunt, every batch of a strain is #1.
    for (const n of numbers) {
      const own = mine.filter((b) => b.phenoNumber === n);
      const flips = own
        .filter((b) => b.origin === "seed")
        .flatMap((b) => {
          const on = day(b, ["flipped", "flowering"]);
          return on ? [{ label: b.label, on }] : [];
        })
        .sort((a, b) => a.on.localeCompare(b.on));
      const late = own
        .filter((b) => b.origin === "clone")
        .map((b) => ({ label: b.label, on: day(b, ["cloned"]) }))
        .filter((c) => flips[0] && c.on && c.on > flips[0].on);
      if (late.length === 0) continue;
      const others = late.length > 1 ? ` and ${late.length - 1} more` : "";
      warnings.push(
        `${s.name} #${n}: ${late[0].label} (cut ${formatCalendarDay(late[0].on!)})${others} ${late.length > 1 ? "were" : "was"} cut after ${flips[0].label} flowered on ${formatCalendarDay(flips[0].on)}.`,
      );
    }
  }
  return warnings;
}

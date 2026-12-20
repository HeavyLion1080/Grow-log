// Turns the T14 entry sheet into what the one-time import saves (scripts/import-grow.mts), or a
// list of every problem. Pure, so it's tested without a database. Every rule the app already has
// comes from the app's own code: the strain and pheno checks, the grid, the stages and the dates of
// a batch that's already growing (firstEvents, the same as the Add batch form).
import { dayIn } from "../app/batches/event-time.ts";
import { daysBetween, isUnknownStart } from "../app/batches/day-counter.ts";
import {
  CURRENT_STAGES,
  type CurrentStage,
  type ExistingEvent,
  type StepDate,
  type StepDates,
  type StepField,
} from "../app/batches/existing-steps.ts";
import { firstEvents } from "../app/batches/first-events.ts";
import { MAX_PLANT_COUNT } from "../app/batches/limits.ts";
import { type Grid, readGrid, zoneLabels } from "../app/rooms/zone-labels.ts";
import { phenoRange } from "../app/strains/pheno-range.ts";
import {
  checkPhenoRows,
  checkStrainFields,
  type PhenoRow,
  type StrainFields,
} from "../app/strains/strain-checks.ts";
import { isOrigin, type Origin } from "../db/origins.ts";
import { isRoomType, ROOM_TYPE_CHOICES, type RoomType } from "../db/room-types.ts";
import { cellDay, type CellValue, type Workbook } from "./xlsx.mts";

export type PlannedTable = { name: string; grid: Grid };
export type PlannedRoom = { name: string; type: RoomType; tables: PlannedTable[] };
export type PlannedStrain = StrainFields & { phenoRows: PhenoRow[] };
export type PlannedBatch = {
  /** The row on the Batches tab, for messages. */
  row: number;
  label: string;
  strain: string;
  phenoNumber: number;
  /** Pop seeds makes the pheno; Add batch uses one from the Strains tab or a Pop seeds row. */
  enterWith: "add" | "pop";
  plantCount: number;
  isMother: boolean;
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
  /** What the sheet's Totals tab says. */
  totals: Partial<Counts>;
};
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

type SheetRow = { row: number; get: (column: string) => CellValue };

/**
 * A tab's rows, found by their headers on row 1, without blank rows and EXAMPLE rows. Undefined,
 * with problems, if the tab or a header is missing.
 */
function readTab(wb: Workbook, tab: string, columns: string[], problems: string[]): SheetRow[] | undefined {
  const name = [...wb.sheets.keys()].find((n) => nameKey(n) === nameKey(tab));
  const rows = name === undefined ? undefined : wb.sheets.get(name);
  if (!rows) {
    problems.push(`There's no ${tab} tab.`);
    return undefined;
  }
  const headers = (rows[0] ?? []).map(headerKey);
  const index = new Map<string, number>();
  let missing = false;
  for (const column of columns) {
    const at = headers.indexOf(column);
    if (at < 0) {
      problems.push(`The ${tab} tab has no "${column}" column on row 1.`);
      missing = true;
    }
    index.set(column, at);
  }
  if (missing) return undefined;

  const out: SheetRow[] = [];
  rows.slice(1).forEach((cells, i) => {
    if (cells.every((c) => text(c) === "")) return;
    if (/^example\b/i.test(text(cells[0] ?? null))) return;
    out.push({ row: i + 2, get: (column) => cells[index.get(column)!] ?? null });
  });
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

/** Numbers and ranges like "1-30, 35", as typed numbers, or an error. */
export function readNumberList(value: CellValue): string[] | string {
  const out: string[] = [];
  for (const part of text(value).split(/[,;\s]+/).filter(Boolean)) {
    const range = /^(\d+)\s*[-–]\s*(\d+)$/.exec(part);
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
const STRAIN_COLUMNS = [
  "strain",
  "breeder",
  "cross",
  "came from",
  "autoflower",
  "pheno numbers you add by hand",
  "how many phenos by hand",
  "keepers",
  "phenos go in with",
];
const DATE_COLUMNS: Record<StepField, [string, string, string]> = {
  start: ["start date", "start is", "start date"],
  rooted: ["rooted date", "rooted is", "rooted date"],
  to_veg: ["to-veg date", "to-veg is", "to-veg date"],
  flower: ["flip date", "flip is", "flip date"],
  zone: ["in this zone since", "zone date is", "zone date"],
};
const BATCH_COLUMNS = [
  "label",
  "strain",
  "pheno #",
  "enter with",
  "plants",
  "mother",
  "room",
  "table",
  "zone",
  "stage now",
  "seed or clone",
  "sown together",
  ...Object.values(DATE_COLUMNS).flatMap(([date, is]) => [date, is]),
];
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

type StrainRow = PlannedStrain & { row: number; goesInWith?: "add" | "pop" | "both" };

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
    });
    if (fields.error !== undefined) {
      problems.push(`${at}: ${fields.error}`);
      continue;
    }

    const numbers = readNumberList(r.get("pheno numbers you add by hand"));
    const keepers = readNumberList(r.get("keepers"));
    if (typeof numbers === "string") problems.push(`${at}: pheno numbers ${numbers}`);
    if (typeof keepers === "string") problems.push(`${at}: keepers ${keepers}`);
    if (typeof numbers === "string" || typeof keepers === "string") continue;
    const keeperSet = new Set(keepers.map(Number));
    const checked = checkPhenoRows(numbers.map((raw) => ({ raw, isKeeper: keeperSet.has(Number(raw)) })));
    if (checked.error !== undefined) {
      problems.push(`${at}: ${checked.error}`);
      continue;
    }
    for (const k of keeperSet) {
      if (!checked.phenoRows.some((p) => p.number === k)) {
        problems.push(`${at}: keeper #${k} isn't in its pheno numbers.`);
      }
    }
    const howManyText = text(r.get("how many phenos by hand"));
    const howMany = howManyText === "" ? 0 : Number(howManyText);
    if (howMany !== checked.phenoRows.length) {
      problems.push(
        `${at}: "How many phenos by hand" says ${howManyText || "nothing"}, but its pheno numbers list ${checked.phenoRows.length}.`,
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
    strains.set(nameKey(fields.name), { ...fields, phenoRows: checked.phenoRows, row: r.row, goesInWith });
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
  const day = cellDay(date, date1904);
  if (typed && !day) return `the ${what} "${typed}" isn't a date.`;
  if (known === "unknown" || (!known && !typed)) {
    return typed ? `the ${what} has a date but says Unknown.` : { kind: "unknown" };
  }
  if (known !== "exact" && known !== "guess") {
    return `say whether the ${what} is Exact, Guess or Unknown.`;
  }
  if (!day) return `the ${what} is ${known === "exact" ? "Exact" : "a Guess"} but has no date.`;
  if (day > today) return `the ${what} ${day} is in the future.`;
  // A guess is saved the way the form saves "about N days ago", with the same note.
  return known === "exact" ? { kind: "date", day } : { kind: "ago", days: daysBetween(day, today) };
}

/**
 * The import, worked out from the sheet. `problems` lists everything that stops it; `warnings`
 * are worth a look but don't.
 */
export function planImport(
  wb: Workbook,
  { today, timeZone }: Clock,
): { plan?: ImportPlan; problems: string[]; warnings: string[] } {
  const problems: string[] = [];
  const warnings: string[] = [];
  const roomRows = readTab(wb, "Rooms", ROOM_COLUMNS, problems);
  const strainRows = readTab(wb, "Strains", STRAIN_COLUMNS, problems);
  const batchRows = readTab(wb, "Batches", BATCH_COLUMNS, problems);
  const totalRows = readTab(wb, "Totals", TOTAL_COLUMNS, problems);
  if (!roomRows || !strainRows || !batchRows || !totalRows) return { problems, warnings };

  const rooms = readRooms(roomRows, problems);
  const strains = readStrains(strainRows, problems);

  const labels = new Map<string, number>();
  const popMade = new Map<string, Map<number, number>>(); // strain → pheno number → row
  const pops = new Map<string, SeedPop>();
  const popSown = new Map<string, { day: string; row: number }>();
  const batches: PlannedBatch[] = [];

  for (const r of batchRows) {
    const label = text(r.get("label"));
    const at = `Batches row ${r.row}${label ? ` (${label})` : ""}`;
    const before = problems.length;
    const problem = (message: string) => problems.push(`${at}: ${message}`);

    if (!label) problem("the label is missing.");
    else if (labels.has(nameKey(label))) problem(`the same label is on row ${labels.get(nameKey(label))}.`);
    else labels.set(nameKey(label), r.row);

    const strainName = text(r.get("strain"));
    const strain = strains.get(nameKey(strainName));
    if (!strain) problem(strainName ? `the strain "${strainName}" isn't on the Strains tab.` : "the strain is missing.");

    const enterWith = nameKey(text(r.get("enter with")));
    const isPop = enterWith === "pop seeds";
    if (!isPop && enterWith !== "add batch") problem("Enter with must be Add batch or Pop seeds.");

    const phenoText = text(r.get("pheno #"));
    const phenoNumber = Number(phenoText);
    if (!phenoText) problem("the pheno # is missing.");
    else if (!Number.isInteger(phenoNumber) || phenoNumber < 1) {
      problem(`pheno # "${phenoText}" must be a whole number of 1 or more.`);
    }

    const plantCount = Number(text(r.get("plants")));
    if (!Number.isInteger(plantCount) || plantCount < 1 || plantCount > MAX_PLANT_COUNT) {
      problem(`Plants must be a whole number from 1 to ${MAX_PLANT_COUNT}.`);
    } else if (isPop && plantCount !== 1) {
      problem("a Pop seeds row is one seed, so Plants must be 1.");
    }
    const isMother = yesNo(r.get("mother"));
    if (isMother === undefined) problem("Mother must be Yes or No.");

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
    if (stageText === "drying") problem("drying plants can't be imported. Add it as Flower, then log Harvested in the app.");
    else if (!stage) problem(`Stage now must be one of ${CURRENT_STAGES.join(", ")}.`);
    const originText = nameKey(text(r.get("seed or clone")));
    const origin = isOrigin(originText) ? originText : undefined;
    if (!origin) problem("Seed or clone must be Seed or Clone.");
    if (isPop && origin && origin !== "seed") problem("a Pop seeds row is a seed, so it can't be a clone.");

    const popName = text(r.get("sown together"));
    if (popName && origin === "clone") problem(`"Sown together" is only for seed plants, but this is a clone.`);

    const dates = {} as StepDates;
    for (const [field, [dateColumn, isColumn, what]] of Object.entries(DATE_COLUMNS) as [
      StepField,
      [string, string, string],
    ][]) {
      const d = stepDate(r.get(dateColumn), r.get(isColumn), what, wb.date1904, today);
      if (typeof d === "string") problem(d);
      else dates[field] = d;
    }

    // A seed pop is one strain sown on one day, like one Pop seeds form. Checked before the
    // other rows are left out, so a clash shows in the same run as the row's other problems.
    let seedPop: string | undefined;
    if (popName && strain && origin !== "clone") {
      seedPop = `name:${nameKey(popName)}`;
      const pop = pops.get(seedPop);
      const startIs = nameKey(text(r.get("start is")));
      const sown = startIs === "unknown" ? undefined : cellDay(r.get("start date"), wb.date1904);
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
        problem(`"${popName}" was sown on ${known.day} on row ${known.row}, but this row says ${sown}. One seed pop is sown on one day.`);
      }
    }

    // Where the pheno comes from: the Strains tab, or this row if it's a Pop seeds row.
    if (strain && Number.isInteger(phenoNumber) && phenoNumber >= 1) {
      const name = `${strain.name} #${phenoNumber}`;
      const isListed = strain.phenoRows.some((p) => p.number === phenoNumber);
      if (isPop) {
        const made = popMade.get(nameKey(strain.name)) ?? new Map<number, number>();
        popMade.set(nameKey(strain.name), made);
        if (strain.goesInWith === "add") problem(`${strain.name}'s phenos go in with Add phenos, not Pop seeds.`);
        if (isListed) problem(`${name} is on the Strains tab, but a Pop seeds row makes a new pheno.`);
        else if (made.has(phenoNumber)) problem(`row ${made.get(phenoNumber)} already pops ${name}.`);
        else made.set(phenoNumber, r.row);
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

    batches.push({
      row: r.row,
      label,
      strain: strain.name,
      phenoNumber,
      enterWith: isPop ? "pop" : "add",
      plantCount,
      isMother: isMother ?? false,
      room: room.name,
      table: table.name,
      zone,
      stage,
      origin,
      seedPop,
      events: first.events,
    });
  }

  // Add batch rows need a pheno that's listed or popped. Checked after every row, since a pop can
  // come after the clones cut from it.
  for (const b of batches) {
    const strain = strains.get(nameKey(b.strain))!;
    const popped = popMade.get(nameKey(b.strain));
    if (b.enterWith === "pop") continue;
    if (!strain.phenoRows.some((p) => p.number === b.phenoNumber) && !popped?.has(b.phenoNumber)) {
      problems.push(
        `Batches row ${b.row} (${b.label}): ${b.strain} #${b.phenoNumber} isn't on the Strains tab or made by a Pop seeds row.`,
      );
    }
  }

  const plannedStrains: PlannedStrain[] = [...strains.values()].map((s) => ({
    name: s.name,
    breeder: s.breeder,
    cross: s.cross,
    origin: s.origin,
    isAutoflower: s.isAutoflower,
    phenoRows: [
      ...s.phenoRows,
      ...[...(popMade.get(nameKey(s.name))?.keys() ?? [])].map((number) => ({ number, isKeeper: false })),
    ].sort((a, b) => a.number - b.number),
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

  // The expected counts come from the sheet's own Totals tab.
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
  if (problems.length === 0) {
    for (const [, key] of TOTALS) {
      if (totals[key] === undefined) problems.push(`The Totals tab has no number for ${key}.`);
      else if (totals[key] !== counts[key]) {
        problems.push(`The Totals tab says ${totals[key]} ${key}, but the other tabs make ${counts[key]}.`);
      }
    }
  }

  warnings.push(...pairWarnings(plannedStrains, batches, timeZone));
  if (problems.length > 0) return { problems, warnings };
  return {
    plan: { rooms: [...rooms.values()], strains: plannedStrains, batches, seedPops: [...pops.values()], counts, totals },
    problems,
    warnings,
  };
}

/**
 * Worth a look in a pheno hunt: a pheno with no batch, a seed plant with no clone or the other way
 * round, and a clone cut after its seed plant flipped.
 */
function pairWarnings(strains: PlannedStrain[], batches: PlannedBatch[], timeZone: string): string[] {
  const warnings: string[] = [];
  const day = (b: PlannedBatch, types: string[]) => {
    const e = b.events.find((x) => types.includes(x.type));
    return e && !isUnknownStart(e) ? dayIn(timeZone, e.occurredAt) : undefined;
  };
  for (const s of strains) {
    for (const { number } of s.phenoRows) {
      const mine = batches.filter((b) => nameKey(b.strain) === nameKey(s.name) && b.phenoNumber === number);
      const name = `${s.name} #${number}`;
      if (mine.length === 0) {
        warnings.push(`${name} has no batch.`);
        continue;
      }
      if (s.origin !== "seed") continue;
      const seeds = mine.filter((b) => b.origin === "seed");
      const clones = mine.filter((b) => b.origin === "clone");
      if (seeds.length > 0 && clones.length === 0) warnings.push(`${name} has a seed plant but no clone.`);
      if (clones.length > 0 && seeds.length === 0) warnings.push(`${name} has a clone but no seed plant.`);
      for (const seed of seeds) {
        const flipped = day(seed, ["flipped", "flowering"]);
        for (const clone of clones) {
          const cut = day(clone, ["cloned"]);
          if (flipped && cut && cut > flipped) {
            warnings.push(`${clone.label} was cut on ${cut}, after ${seed.label} flowered on ${flipped}.`);
          }
        }
      }
    }
  }
  return warnings;
}

/**
 * Why this file can't go into this database, or undefined. A test copy of the sheet (TEST in its file
 * name, with made-up tables and zones) only ever goes into the dev branch.
 */
export function testFileRefusal(fileName: string, isDev: boolean): string | undefined {
  const name = fileName.split(/[\\/]/).pop() ?? fileName;
  if (!isDev && /(^|[^a-z])test([^a-z]|$)/i.test(name)) {
    return `${name} is a test copy (TEST in its name), and this isn't the dev branch. Test copies only go into dev.`;
  }
  return undefined;
}

/** The database before an import: every table empty except the proof room, its table and zones, and the one user. */
export function emptyProblems(counts: Map<string, number>): string[] {
  const allowed: Record<string, number | "any"> = {
    "public.rooms": 1,
    "public.tables": 1,
    "public.zones": "any",
    "public.users": 1,
  };
  const problems: string[] = [];
  for (const [table, count] of counts) {
    if (!table.startsWith("public.")) continue;
    const allow = allowed[table] ?? 0;
    if (allow !== "any" && count !== allow) {
      problems.push(`${table.slice(7)} has ${count} row${count === 1 ? "" : "s"}, but it should have ${allow}.`);
    }
  }
  for (const table of Object.keys(allowed)) {
    if (!counts.has(table)) problems.push(`There's no ${table.slice(7)} table.`);
  }
  return problems;
}

/** Why the proof room in the database doesn't match the sheet, or undefined if it does. */
export function proofRoomProblem(
  plan: ImportPlan,
  inDatabase: { room: { name: string; type: string }; table: { name: string; grid?: Grid } },
): string | undefined {
  const { room, table } = inDatabase;
  const planned = plan.rooms.find((r) => nameKey(r.name) === nameKey(room.name));
  if (!planned) return `The proof room "${room.name}" isn't on the Rooms tab.`;
  if (planned.type !== room.type) {
    return `The proof room is a ${room.type} room, but the Rooms tab says ${planned.type}.`;
  }
  const plannedTable = planned.tables.find((t) => nameKey(t.name) === nameKey(table.name));
  if (!plannedTable) return `The proof room's table "${table.name}" isn't on the Rooms tab.`;
  if (!table.grid) return `The proof room's table "${table.name}" has zones that aren't a full grid.`;
  const { rows, columns } = plannedTable.grid;
  if (table.grid.rows !== rows || table.grid.columns !== columns) {
    return `The proof room's table "${table.name}" is ${table.grid.rows} rows of ${table.grid.columns}, but the Rooms tab says ${rows} of ${columns}.`;
  }
  return undefined;
}

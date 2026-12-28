import { ORIGIN_LABELS, ORIGINS } from "../../db/origins";
import { ROOM_TYPES } from "../../db/room-types";
import { CURRENT_STAGES } from "../batches/existing-steps";
import { type Column, type NewSheet, writeXlsx } from "./write-xlsx";

// The blank entry sheet a grower fills in (T75). planImport in import-plan.ts reads it back:
// blank-sheet.test.ts checks that every column here is one it reads.

const YES_NO = ["Yes", "No"];
const HOW_SURE = ["Exact", "Guess", "Unknown"];
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** A date and how sure the grower is of it. */
const dated = (date: string, is: string): Column[] => [
  { header: date, width: 24, isDate: true },
  { header: is, width: 13, choices: HOW_SURE },
];

const HOW_TO = [
  "Fill in the Rooms tab, then Strains, then Batches. Leave the column names on row 1 as they are.",
  "Rows that start with EXAMPLE are never imported. Leave them, delete them, or type over the whole row.",
  "",
  "ROOMS: one row for each table, shelf, rack or tent. A room with 3 tables is on 3 rows, with the same room name.",
  "Rows and columns are how the plants stand on it. 2 rows of 4 makes the zones A1 to A4 and B1 to B4.",
  "",
  "STRAINS: one row for each strain. No breeder? Type Unknown.",
  "Came from: Seed if you popped it, Clone if you got it as a cut.",
  "Pheno numbers is only for plants you keep a number for but aren't growing now, e.g. 1-5, 9. The ones on the Batches tab are added by themselves.",
  "Autoflower: an empty box means No, so fill in Yes for every auto.",
  "Keepers: the numbers you keep, e.g. 3, 7.",
  "Males, Females and Outside cuts are lists of pheno numbers too. An outside cut is one you bought or were given on a strain you also popped.",
  "Flowering time is from the flip, e.g. 8 to 9 weeks. For an auto it's from the day it was sown, e.g. 75 days.",
  "",
  "BATCHES: one row for each group of plants that are the same strain and pheno, started together and stand in one zone.",
  "Label is what's on the tag. Pheno # is the plant's number in a pheno hunt. Not hunting? Use 1.",
  "Mother: an empty box means No. Stage now: Seedling, Clone, Veg, Flower or Drying. Plants that hang already need their harvest date.",
  "Mother since is the day it became one. Cut from is for clones: the label of the batch they were cut from, which has to be on this tab too.",
  "Sown together is optional: the same name on every row of one seed pop, e.g. October pop.",
  "",
  "DATES: type them like 2026-10-31, or like 20 days ago. Next to each, pick Exact, Guess or Unknown. A date with nothing next to it counts as exact.",
  "A Guess needs a rough date. For Unknown, leave the date empty.",
  "Only fill in dates the plant has had: no flip date if it's still in veg, and no rooted date if it's from seed.",
  "A plant in veg needs its to-veg date, and one in flower its flip date. A guess is fine.",
];

const SHEETS: NewSheet[] = [
  { name: "How to", columns: [{ header: "How to fill in this sheet", width: 130 }], rows: HOW_TO.map((line) => [line]) },
  {
    name: "Rooms",
    columns: [
      { header: "Room", width: 26, isText: true },
      { header: "Room type", width: 12, choices: ROOM_TYPES.map(capital) },
      { header: "Table", width: 18, isText: true },
      { header: "Rows (letters)", width: 14 },
      { header: "Columns (numbers)", width: 18 },
    ],
    rows: [["EXAMPLE Flower room", "Flower", "Table 1", 2, 4]],
  },
  {
    name: "Strains",
    columns: [
      { header: "Strain", width: 26, isText: true },
      { header: "Breeder", width: 20, isText: true },
      { header: "Cross (optional)", width: 24, isText: true },
      { header: "Came from", width: 12, choices: ORIGINS.map((o) => ORIGIN_LABELS[o]) },
      { header: "Autoflower", width: 12, choices: YES_NO },
      { header: "Pheno numbers (optional)", width: 24, isText: true },
      { header: "Keepers (optional)", width: 20, isText: true },
      { header: "Nicknames (optional)", width: 22, isText: true },
      { header: "Flowering time (optional)", width: 24, isText: true },
      { header: "Males (optional)", width: 18, isText: true },
      { header: "Females (optional)", width: 18, isText: true },
      { header: "Outside cuts (optional)", width: 22, isText: true },
    ],
    rows: [["EXAMPLE Gelato", "Unknown", "Sunset Sherbert x Thin Mint", "Seed", "No", "1-5, 9", "3", "Gelly", "8 to 9 weeks", "1", "2, 3", "9"]],
  },
  {
    name: "Batches",
    columns: [
      { header: "Label (same as tag)", width: 26, isText: true },
      { header: "Strain", width: 22, isText: true, choices: { from: "Strains!$A$2:$A$301" } },
      { header: "Pheno #", width: 9 },
      { header: "Plants", width: 8 },
      { header: "Mother", width: 9, choices: YES_NO },
      { header: "Mother since (optional)", width: 22, isDate: true },
      { header: "Cut from (optional)", width: 24, isText: true },
      { header: "Room", width: 20, isText: true },
      { header: "Table", width: 14, isText: true },
      { header: "Zone", width: 7, isText: true },
      { header: "Stage now", width: 12, choices: [...CURRENT_STAGES] },
      { header: "Seed or clone", width: 13, choices: ORIGINS.map((o) => ORIGIN_LABELS[o]) },
      { header: "Sown together (optional)", width: 24, isText: true },
      ...dated("Start date (sown/cloned)", "Start is"),
      ...dated("Rooted date (clones)", "Rooted is"),
      ...dated("To-veg date", "To-veg is"),
      ...dated("Flip date (autos: first pistils)", "Flip is"),
      ...dated("Harvest date (drying plants)", "Harvest is"),
      ...dated("In this zone since", "Zone date is"),
    ],
    // 46296 is 2026-10-01, the way a spreadsheet saves a date.
    rows: [
      ["EXAMPLE Gelato 3", "EXAMPLE Gelato", 3, 1, "No", null, null, "EXAMPLE Flower room", "Table 1", "A1", "Flower", "Seed", "October pop", 46296, "Exact", null, null, 46317, "Guess", 46357, "Exact", null, null, null, "Unknown"],
    ],
  },
];

/** Every column the grower sees, by tab, for the tests. */
export const BLANK_COLUMNS = Object.fromEntries(SHEETS.map((s) => [s.name, s.columns.map((c) => c.header)]));

export function blankSheet(): Buffer {
  return writeXlsx(SHEETS);
}

// The sample grow for scripts/seed-dev.mts (T13c2), and the rows it becomes. Pure, so it can be tested
// without a database. Every date is a number of days before today, so the day counts come out the
// same whenever it's run: a stage that started 21 days ago is on day 22.
//
// Every batch says what the app should show for it (`expect`). The tests and the script both check
// that with the app's own functions (seedProblems). When a ticket adds a stage, an event type or a
// table, add a sample of it here.
import type { SmokeScores } from "../db/smoke-review.ts";
import type { Aspect } from "../db/see-and-do.ts";
import { followable } from "../app/batches/follow-ups.ts";
import type { Decision } from "../db/pheno-decisions.ts";
import type { EventType } from "../db/event-types.ts";
import type { RoomType } from "../db/room-types.ts";
import { READY_TAGS } from "../db/note-tags.ts";
import type { WeighedAs } from "../db/weighed-as.ts";
import {
  activeEvents,
  batchStatus,
  carriedOver,
  type Stage,
} from "../app/batches/batch-status.ts";
import {
  type Clock,
  dayNumber,
  hasDayCount,
  isStageStartEstimated,
  stageStartedAt,
} from "../app/batches/day-counter.ts";
import { dayIn, pickedTime } from "../app/batches/event-time.ts";
import { type CurrentStage, knownDate, type StepDate, withGuess } from "../app/batches/existing-steps.ts";
import { firstEvents } from "../app/batches/first-events.ts";
import type { PhenoSex } from "../db/pheno-sex.ts";
import type { PhenoRow, StrainFields } from "../app/strains/strain-checks.ts";
import type { Grid } from "../app/rooms/zone-labels.ts";

// ---- What a sample batch looks like ----

/** A date for a step of a batch added while growing: days ago, a guess, or left out if unknown. */
type Known = number | { guessWeeks: number };

type Start =
  /** "Add batch" or "Pop seeds": the start and the first move on one day. */
  | { new: number }
  /** "Add existing batch". `zone` is when it went into its zone. */
  | { existing: CurrentStage; start?: Known; rooted?: Known; veg?: Known; flower?: Known; zone?: Known };

type Later = {
  type: Exclude<EventType, "sown" | "cloned" | "voided" | "edited" | "split">;
  ago: number;
  /** Moves only, e.g. "Veg room · Table 1 · A1". */
  zone?: string;
  loss?: number;
  grams?: number;
  /** Trimmed weights (T81) and dry dones judged with a meter (T89) only. */
  trimGrams?: number;
  larfGrams?: number;
  meterReading?: number;
  /** Smoke reviews only (T29). */
  review?: SmokeScores;
  reviewer?: string;
  weighedAs?: WeighedAs;
  /** Heights only (T25). */
  inches?: number;
  notes?: string;
  /** Ratings, problems, trainings and responses (T26, T116, T27). A follow-up answers the latest one before it. */
  aspect?: Aspect;
  detail?: string;
  score?: number;
  cloudyPercent?: number;
  /** Notes only (T61): names from READY_TAGS. */
  tags?: (typeof READY_TAGS)[number]["name"][];
  /** It was first logged on this day, then "Wrong date" gave it `ago`. */
  loggedAgo?: number;
  /** The fixed date is only a guess. Needs `loggedAgo`, since only a date fix can make one. */
  isGuess?: boolean;
  /** Logged, then undone with "Didn't happen", for this reason. */
  undone?: string;
};

type Undo = { undo: EventType; reason: string };
type Split = { split: number; undone?: boolean };

export type Expected = {
  /** "split" is an original whose plants are in new batches, "undone" a part of an undone split. */
  kind: "current" | "archived" | "split" | "undone";
  stage: Stage;
  /** The day number on screen. Left out if the start is unknown or the stage has no days. */
  day?: number;
  isEstimated?: boolean;
  isRooted?: boolean;
  plants: number;
  zone: string;
};

export type SampleBatch = {
  label: string;
  strain: string;
  pheno: number;
  plants: number;
  isMother?: boolean;
  /** The label of the batch it was cut from (T63). */
  cutFrom?: string;
  origin: "seed" | "clone";
  /** Batches with the same name here were sown in one "Pop seeds". */
  pop?: string;
  zone: string;
  start: Start;
  then?: (Later | Undo | Split)[];
  expect: Expected;
};

/** A new batch made by splitting the batch labeled `from`. */
export type SamplePart = Pick<SampleBatch, "label" | "plants" | "zone" | "expect"> & {
  from: string;
  then?: Later[];
};

export type SampleRoom = {
  name: string;
  type: RoomType;
  /** No longer used (T65). */
  isHidden?: true;
  /** `own`: the grower's own labels (T64). In this file a zone still goes by its spot, e.g. A1. */
  tables: { name: string; grid: Grid; own?: Record<string, string> }[];
};
export type SampleStrain = StrainFields & { phenos: PhenoRow[] };

// ---- The sample grow ----

const HUNT = "Sunset Sherb";
const CUT = "Garlic Cookies";
const AUTO = "Blueberry Auto";
const PAST = "Lemon Haze";

export const ROOMS: SampleRoom[] = [
  {
    name: "Clone room",
    type: "clone",
    tables: [
      { name: "Tray 1", grid: { rows: 2, columns: 4 } },
      { name: "Tray 2", grid: { rows: 2, columns: 3 } },
    ],
  },
  {
    name: "Veg room",
    type: "veg",
    tables: [
      { name: "Table 1", grid: { rows: 2, columns: 4 } },
      { name: "Table 2", grid: { rows: 2, columns: 4 } },
    ],
  },
  {
    name: "Flower room 1",
    type: "flower",
    tables: [
      { name: "Table 1", grid: { rows: 2, columns: 4 } },
      { name: "Table 2", grid: { rows: 2, columns: 4 } },
    ],
  },
  { name: "Flower room 2", type: "flower", tables: [{ name: "Table 1", grid: { rows: 2, columns: 4 } }] },
  { name: "Drying room", type: "drying", tables: [{ name: "Rack 1", grid: { rows: 1, columns: 6 }, own: { A1: "Top", A2: "Top 2", A3: "Middle" } }] },
  // Taken down since, but an old batch flowered in it.
  { name: "Old tent", type: "flower", isHidden: true, tables: [{ name: "Shelf 1", grid: { rows: 1, columns: 2 } }] },
];

const phenos = (from: number, to: number, keeper?: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ number: from + i, isKeeper: from + i === keeper }));

/** When it's ready (T47). The hunt and the autoflower have one, and the cut has its own on its pheno. */
const ready = (flowerDaysMin: number, flowerDaysMax: number, flowerDaysFromSeed = false) => ({ flowerDaysMin, flowerDaysMax, flowerDaysFromSeed });

/** #2 was a male, #3 hermed later, and the seedlings (#5 to #10) aren't known yet (T124). */
const HUNT_SEXES: Record<number, PhenoSex | undefined> = { 1: "female", 2: "male", 3: "female", 4: "female" };

export const STRAINS: SampleStrain[] = [
  // A pheno hunt: #1 to #4 were popped first, #5 to #10 are seedlings now. #1700 is an outside cut, so
  // the next pop starts at #11 (T216).
  { name: HUNT, breeder: "Sample Seeds", cross: "Sunset x Sherb", origin: "seed", isAutoflower: false, nicknames: ["SunSherb"], ...ready(56, 63), phenos: [...phenos(1, 10, 4).map((p) => ({ ...p, sex: HUNT_SEXES[p.number] })), { number: 1700, isKeeper: false, isCut: true }] },
  { name: CUT, breeder: "Sample Cuts", cross: null, origin: "clone", isAutoflower: false, phenos: phenos(1700, 1700, 1700).map((p) => ({ ...p, ...ready(53, 53) })) },
  { name: AUTO, breeder: "Sample Autos", cross: null, origin: "seed", isAutoflower: true, ...ready(75, 85, true), phenos: phenos(1, 2) },
  // Harvested before, nothing growing now.
  { name: PAST, breeder: "Sample Seeds", cross: null, origin: "seed", isAutoflower: false, phenos: phenos(1, 1) },
  // Never grown, like a new pack of seeds.
  { name: "Purple Punch", breeder: "Sample Seeds", cross: null, origin: "seed", isAutoflower: false, phenos: [] },
];

/** What was decided on the hunt's phenos (T71, T72). #1 was dropped, but its mother still grows (T73). */
export const DECIDED: { strain: string; pheno: number; ago: number; decision: Decision; reason?: string; notes?: string }[] = [
  { strain: HUNT, pheno: 3, ago: 125, decision: "dropped", reason: "Hermed" },
  { strain: HUNT, pheno: 1, ago: 75, decision: "candidate", reason: "Yield" },
  { strain: HUNT, pheno: 4, ago: 74, decision: "keeper", reason: "Terps", notes: "Loudest of the four." },
  { strain: HUNT, pheno: 1, ago: 60, decision: "dropped", reason: "Weak terps", notes: "Yielded well, but #4 smells better." },
  { strain: PAST, pheno: 1, ago: 118, decision: "candidate", reason: "Smoke" },
];

const cloneTray = (label: string) => `Clone room · Tray 1 · ${label}`;
const seedTray = (label: string) => `Clone room · Tray 2 · ${label}`;
const veg1 = (label: string) => `Veg room · Table 1 · ${label}`;
const veg2 = (label: string) => `Veg room · Table 2 · ${label}`;
const flower1 = (label: string) => `Flower room 1 · Table 1 · ${label}`;
const flower2 = (label: string) => `Flower room 1 · Table 2 · ${label}`;
const rack = (label: string) => `Drying room · Rack 1 · ${label}`;

export const SPLIT_LABEL = "Split in 3";
export const UNDONE_SPLIT_LABEL = "Undone split";

export const BATCHES: SampleBatch[] = [
  // The first pop of the hunt: one harvested, one male, one herm, and the keeper kept as a mother.
  {
    label: "Hunt 1", strain: HUNT, pheno: 1, plants: 1, origin: "seed", pop: "first", zone: seedTray("A1"), start: { new: 210 },
    then: [
      { type: "to_veg", ago: 195 },
      { type: "moved", ago: 195, zone: veg1("A1") },
      { type: "flipped", ago: 150 },
      { type: "moved", ago: 150, zone: flower1("A1") },
      { type: "harvested", ago: 88, grams: 620, weighedAs: "whole_plant" },
      { type: "moved", ago: 88, zone: rack("A1") },
      { type: "dry_done", ago: 76, grams: 136.5, aspect: "stem_snap" },
      // Trimmed over two days, then weighed again after the cure (T81).
      { type: "trimmed", ago: 75, grams: 70, trimGrams: 14, larfGrams: 6, aspect: "more" },
      { type: "trimmed", ago: 74, grams: 28.5, trimGrams: 7.5 },
      { type: "cured", ago: 62, grams: 96 },
      { type: "archived", ago: 60, notes: "Good yield, but not much smell." },
    ],
    expect: { kind: "archived", stage: "Archived", plants: 1, zone: rack("A1") },
  },
  {
    label: "Hunt 2", strain: HUNT, pheno: 2, plants: 1, origin: "seed", pop: "first", zone: seedTray("A2"), start: { new: 210 },
    then: [
      { type: "to_veg", ago: 195 },
      { type: "moved", ago: 195, zone: veg1("A2") },
      { type: "loss", ago: 170, loss: 1, notes: "Male." },
    ],
    // No plants left, but never archived.
    expect: { kind: "current", stage: "Veg", day: 196, plants: 0, zone: veg1("A2") },
  },
  {
    label: "Hunt 3", strain: HUNT, pheno: 3, plants: 1, origin: "seed", pop: "first", zone: seedTray("A3"), start: { new: 210 },
    then: [
      { type: "to_veg", ago: 195 },
      { type: "moved", ago: 195, zone: veg1("A3") },
      { type: "flipped", ago: 150 },
      { type: "moved", ago: 150, zone: flower1("A3") },
      { type: "herm", ago: 126, notes: "Bananas on the lower buds." },
      { type: "archived", ago: 125, notes: "Hermied in week 4." },
    ],
    expect: { kind: "archived", stage: "Archived", plants: 1, zone: flower1("A3") },
  },
  {
    label: "Hunt 4", strain: HUNT, pheno: 4, plants: 1, isMother: true, origin: "seed", pop: "first", zone: seedTray("B1"), start: { new: 210 },
    then: [
      { type: "to_veg", ago: 195 },
      { type: "moved", ago: 195, zone: veg1("A4") },
      { type: "moved", ago: 120, zone: veg2("B4") },
      { type: "mother_start", ago: 120 },
      { type: "note", ago: 4, notes: "Topped, and took 12 cuts." },
    ],
    expect: { kind: "current", stage: "Veg", day: 196, plants: 1, zone: veg2("B4") },
  },

  {
    // No day it became a mother, so its page asks for it (T63).
    label: "Hunt 1 mother", strain: HUNT, pheno: 1, plants: 1, isMother: true, origin: "clone", zone: cloneTray("A1"), start: { new: 165 },
    then: [
      { type: "rooted", ago: 154 },
      { type: "to_veg", ago: 150 },
      { type: "moved", ago: 150, zone: veg1("A1") },
    ],
    expect: { kind: "current", stage: "Veg", day: 151, plants: 1, zone: veg1("A1") },
  },

  // The second pop, seedlings now. The first four came up, the last two have no sprout date (T50).
  ...["A1", "A2", "A3", "B1", "B2", "B3"].map((zone, i): SampleBatch => ({
    label: `Hunt ${5 + i}`, strain: HUNT, pheno: 5 + i, plants: 1, origin: "seed", pop: "second", zone: seedTray(zone), start: { new: 8 },
    then: i < 4 ? [{ type: "sprouted", ago: i < 3 ? 5 : 3 }] : [],
    expect: { kind: "current", stage: "Seedling", day: 9, plants: 1, zone: seedTray(zone) },
  })),

  // Clones.
  {
    label: "Fresh cuts", cutFrom: "Hunt 4", strain: HUNT, pheno: 4, plants: 12, origin: "clone", zone: cloneTray("A1"), start: { new: 4 },
    expect: { kind: "current", stage: "Clone", day: 5, plants: 12, zone: cloneTray("A1") },
  },
  {
    label: "Rooted cuts", cutFrom: "Hunt 4", strain: HUNT, pheno: 4, plants: 10, origin: "clone", zone: cloneTray("A2"), start: { new: 16 },
    then: [{ type: "rooted", ago: 6 }],
    expect: { kind: "current", stage: "Clone", day: 17, isRooted: true, plants: 10, zone: cloneTray("A2") },
  },
  {
    // The cloned date is a guess.
    label: "Guessed start", strain: CUT, pheno: 1700, plants: 6, origin: "clone", zone: cloneTray("A3"),
    start: { existing: "Clone", start: { guessWeeks: 2 }, zone: 10 },
    expect: { kind: "current", stage: "Clone", day: 15, isEstimated: true, plants: 6, zone: cloneTray("A3") },
  },
  {
    // Added as veg by mistake with no cloned date, then the veg was undone: a clone with no day number.
    label: "Unknown start", strain: CUT, pheno: 1700, plants: 3, origin: "clone", zone: cloneTray("A4"),
    start: { existing: "Veg", veg: 5, zone: 5 },
    then: [{ undo: "to_veg", reason: "Still in the clone tray." }],
    expect: { kind: "current", stage: "Clone", isEstimated: true, plants: 3, zone: cloneTray("A4") },
  },

  // Veg.
  {
    label: "Veg run", cutFrom: "Hunt 4", strain: HUNT, pheno: 4, plants: 8, origin: "clone", zone: cloneTray("B1"), start: { new: 32 },
    then: [
      { type: "rooted", ago: 22 },
      { type: "to_veg", ago: 20 },
      { type: "moved", ago: 20, zone: veg1("B1") },
      { type: "note", ago: 9, notes: "A few yellow leaves at the bottom.", tags: ["Deficiency", "Feeding"] },
      { type: "moved", ago: 6, zone: veg1("B2") },
      { type: "moved", ago: 2, zone: veg1("B3") },
    ],
    expect: { kind: "current", stage: "Veg", day: 21, plants: 8, zone: veg1("B3") },
  },
  {
    label: "Guessed veg", strain: CUT, pheno: 1700, plants: 5, origin: "clone", zone: veg1("B4"),
    start: { existing: "Veg", veg: { guessWeeks: 3 } },
    expect: { kind: "current", stage: "Veg", day: 22, isEstimated: true, plants: 5, zone: veg1("B4") },
  },
  {
    label: "Cookies mother", strain: CUT, pheno: 1700, plants: 1, isMother: true, origin: "clone", zone: cloneTray("B2"), start: { new: 180 },
    then: [
      { type: "rooted", ago: 169 },
      { type: "to_veg", ago: 165 },
      { type: "mother_start", ago: 150 },
      { type: "moved", ago: 165, zone: veg2("B3") },
    ],
    expect: { kind: "current", stage: "Veg", day: 166, plants: 1, zone: veg2("B3") },
  },
  {
    label: "With losses", strain: CUT, pheno: 1700, plants: 9, origin: "clone", zone: cloneTray("B3"), start: { new: 26 },
    then: [
      { type: "loss", ago: 18, loss: 2, notes: "Didn't root." },
      { type: "rooted", ago: 15 },
      { type: "to_veg", ago: 12 },
      { type: "moved", ago: 12, zone: veg2("A1") },
      { type: "loss", ago: 7, loss: 1, notes: "Stem snapped." },
    ],
    expect: { kind: "current", stage: "Veg", day: 13, plants: 6, zone: veg2("A1") },
  },
  {
    label: SPLIT_LABEL, strain: HUNT, pheno: 4, plants: 12, origin: "clone", zone: cloneTray("B4"), start: { new: 75 },
    then: [
      { type: "rooted", ago: 65 },
      { type: "to_veg", ago: 60 },
      { type: "moved", ago: 60, zone: veg2("A2") },
      { type: "loss", ago: 50, loss: 2, notes: "Runts." },
      { split: 40 },
    ],
    expect: { kind: "split", stage: "Veg", day: 61, plants: 10, zone: veg2("A2") },
  },
  {
    label: UNDONE_SPLIT_LABEL, strain: CUT, pheno: 1700, plants: 6, origin: "clone", zone: cloneTray("B4"), start: { new: 28 },
    then: [
      { type: "rooted", ago: 18 },
      { type: "to_veg", ago: 14 },
      { type: "moved", ago: 14, zone: veg2("B1") },
      { split: 3, undone: true },
    ],
    expect: { kind: "current", stage: "Veg", day: 15, plants: 6, zone: veg2("B1") },
  },

  // Flower.
  {
    label: "Flipped today", cutFrom: "Cookies mother", strain: CUT, pheno: 1700, plants: 4, origin: "clone", zone: cloneTray("A1"), start: { new: 45 },
    then: [
      { type: "rooted", ago: 34 },
      { type: "to_veg", ago: 30 },
      { type: "moved", ago: 30, zone: veg1("A1") },
      { type: "flipped", ago: 0 },
      { type: "moved", ago: 0, zone: flower1("A1") },
    ],
    expect: { kind: "current", stage: "Flower", day: 1, plants: 4, zone: flower1("A1") },
  },
  {
    // The flip was logged two days late, then fixed.
    label: "Fixed flip", strain: HUNT, pheno: 4, plants: 4, origin: "clone", zone: cloneTray("A2"), start: { new: 66 },
    then: [
      { type: "rooted", ago: 55 },
      { type: "to_veg", ago: 51 },
      { type: "moved", ago: 51, zone: veg1("A2") },
      { type: "moved", ago: 21, zone: flower1("A2") },
      { type: "flipped", ago: 21, loggedAgo: 19, notes: "Went into the 12/12 room two days earlier." },
      { type: "note", ago: 3, notes: "Thrips on the lower leaves, on most plants.", tags: ["Pest"] },
    ],
    expect: { kind: "current", stage: "Flower", day: 22, plants: 4, zone: flower1("A2") },
  },
  {
    label: "Guessed flip", strain: CUT, pheno: 1700, plants: 4, origin: "clone", zone: flower1("A4"),
    start: { existing: "Flower", flower: { guessWeeks: 4 } },
    // The same note on three batches in one save (T59), like "Note several" logs it.
    then: [
      { type: "note", ago: 3, notes: "Thrips on the lower leaves, on most plants.", tags: ["Pest"] },
    ],
    expect: { kind: "current", stage: "Flower", day: 29, isEstimated: true, plants: 4, zone: flower1("A4") },
  },
  {
    // A cut someone gave, in flower with no clone of it left, so its hunt says it has no backup (T305).
    label: "Gifted cut", strain: HUNT, pheno: 1700, plants: 2, origin: "clone", zone: flower1("A3"),
    start: { existing: "Flower", flower: { guessWeeks: 3 } },
    expect: { kind: "current", stage: "Flower", day: 22, isEstimated: true, plants: 2, zone: flower1("A3") },
  },
  {
    label: "Late flower", cutFrom: "Cookies mother", strain: CUT, pheno: 1700, plants: 4, origin: "clone", zone: cloneTray("A3"), start: { new: 95 },
    then: [
      { type: "rooted", ago: 84 },
      { type: "to_veg", ago: 80 },
      { type: "moved", ago: 80, zone: veg1("A3") },
      { type: "flipped", ago: 49 },
      { type: "moved", ago: 49, zone: flower1("B1") },
      // A stretch of 1.75, and pistils 9 days after the flip (T25, T25b).
      { type: "height", ago: 49, inches: 20 },
      { type: "first_pistils", ago: 40 },
      { type: "height", ago: 35, inches: 31 },
      // A training that got its response, one that waits for one, and an open problem (T27, T116).
      { type: "training", ago: 28, detail: "Defoliation" },
      { type: "follow_up", ago: 22, score: 8, notes: "Praying again after 3 days." },
      { type: "rating", ago: 21, aspect: "vigor", score: 7 },
      { type: "rating", ago: 6, aspect: "frost", score: 8 },
      { type: "rating", ago: 6, aspect: "terps", score: 9, detail: "Gas, citrus" },
      // From before T306, then a full one.
      { type: "rating", ago: 6, aspect: "amber", score: 5 },
      { type: "rating", ago: 2, aspect: "density", score: 6 },
      { type: "rating", ago: 2, aspect: "stacking", score: 7 },
      { type: "rating", ago: 2, aspect: "amber", score: 10, cloudyPercent: 75 },
      { type: "training", ago: 5, detail: "Lollipopping" },
      { type: "height", ago: 26, inches: 35 },
      { type: "moved", ago: 27, zone: flower1("B2"), undone: "Moved a different batch." },
      { type: "problem", ago: 3, aspect: "pest", detail: "Thrips" },
      { type: "note", ago: 3, notes: "Thrips on the lower leaves, on most plants.", tags: ["Pest"] },
    ],
    expect: { kind: "current", stage: "Flower", day: 50, plants: 4, zone: flower1("B1") },
  },

  // Autoflowers stay in the veg room, on long days.
  {
    label: "Auto 1", strain: AUTO, pheno: 1, plants: 1, origin: "seed", zone: veg2("A3"), start: { new: 54 },
    then: [
      { type: "to_veg", ago: 40 },
      { type: "sprouted", ago: 50 },
      { type: "flowering", ago: 19 },
      { type: "height", ago: 18, inches: 14 },
      { type: "height", ago: 3, inches: 21 },
    ],
    expect: { kind: "current", stage: "Flower", day: 20, plants: 1, zone: veg2("A3") },
  },
  {
    label: "Auto 2", strain: AUTO, pheno: 2, plants: 1, origin: "seed", zone: veg2("A4"), start: { new: 24 },
    then: [{ type: "to_veg", ago: 10 }],
    expect: { kind: "current", stage: "Veg", day: 11, plants: 1, zone: veg2("A4") },
  },

  // One table flipped on one day and chopped over two, with one batch still standing.
  ...(
    [
      {
        label: "Chop 1", zone: "A1",
        then: [
          { type: "harvested", ago: 3, grams: 2480.5, weighedAs: "whole_plant" },
          { type: "moved", ago: 3, zone: rack("A2") },
        ],
        expect: { kind: "current", stage: "Drying", day: 4, plants: 4, zone: rack("A2") },
      },
      {
        label: "Chop 2", zone: "A2",
        then: [
          { type: "harvested", ago: 2 },
          { type: "moved", ago: 2, zone: rack("A3") },
        ],
        expect: { kind: "current", stage: "Drying", day: 3, plants: 4, zone: rack("A3") },
      },
      {
        // The harvest date became a guess, and it was hung a day later.
        label: "Chop 3", zone: "A3",
        then: [
          { type: "moved", ago: 1, zone: rack("A4") },
          { type: "harvested", ago: 2, loggedAgo: 1, isGuess: true, notes: "Hung the next day, not sure when it was cut." },
        ],
        expect: { kind: "current", stage: "Drying", day: 3, isEstimated: true, plants: 4, zone: rack("A4") },
      },
      {
        label: "Still standing", zone: "A4",
        then: [],
        expect: { kind: "current", stage: "Flower", day: 67, plants: 4, zone: flower2("A4") },
      },
    ] satisfies (Pick<SampleBatch, "label" | "zone" | "expect"> & { then: Later[] })[]
  ).map(({ label, zone, then, expect }): SampleBatch => ({
    label, strain: HUNT, pheno: 4, plants: 4, origin: "clone", zone: cloneTray("B1"), start: { new: 110 },
    then: [
      { type: "rooted", ago: 99 },
      { type: "to_veg", ago: 95 },
      { type: "moved", ago: 95, zone: veg2("B2") },
      { type: "flipped", ago: 66 },
      { type: "moved", ago: 66, zone: flower2(zone) },
      ...then,
    ],
    expect,
  })),

  // Dried and archived.
  {
    label: "Dried run", cutFrom: "Cookies mother", strain: CUT, pheno: 1700, plants: 4, origin: "clone", zone: cloneTray("B2"), start: { new: 135 },
    then: [
      { type: "rooted", ago: 124 },
      { type: "to_veg", ago: 120 },
      { type: "moved", ago: 120, zone: veg2("A1") },
      { type: "flipped", ago: 86 },
      { type: "moved", ago: 86, zone: flower2("B1") },
      { type: "harvested", ago: 22, grams: 2150.5, weighedAs: "whole_plant" },
      { type: "moved", ago: 22, zone: rack("A5") },
      // Two branches followed through the dry (T88), then a meter (T89).
      { type: "sample_weight", ago: 21, grams: 118, detail: "Top" },
      { type: "sample_weight", ago: 21, grams: 64.5, detail: "Lower" },
      { type: "sample_weight", ago: 16, grams: 52, detail: "Top" },
      { type: "sample_weight", ago: 16, grams: 25, detail: "Lower" },
      { type: "sample_weight", ago: 11, grams: 29.5, detail: "Top" },
      { type: "dry_done", ago: 10, grams: 473, aspect: "water_activity", meterReading: 0.58 },
      { type: "trimmed", ago: 8, grams: 340, trimGrams: 74, larfGrams: 31 },
      // Two jars (T314): one still a bit wet.
      { type: "jar", ago: 8, aspect: "filled", detail: "1", grams: 170 },
      { type: "jar", ago: 8, aspect: "filled", detail: "2", grams: 168 },
      { type: "jar", ago: 7, aspect: "checked", detail: "1", meterReading: 66 },
      { type: "jar", ago: 7, aspect: "checked", detail: "2", meterReading: 71 },
      { type: "jar", ago: 7, aspect: "opened" },
      { type: "jar", ago: 4, aspect: "checked", detail: "1", meterReading: 62 },
      { type: "jar", ago: 4, aspect: "checked", detail: "2", meterReading: 67 },
      { type: "jar", ago: 4, aspect: "opened" },
      // Two smoke reviews (T29): fresh off the rack, then after a week in the jar.
      { type: "smoke_review", ago: 9, reviewer: "Sam", detail: "Hay, garlic", review: { structure: 8, look: 9, bud_smell: 6, broken_smell: 7, smoothness: 4, potency: 8 }, notes: "Too fresh." },
      { type: "smoke_review", ago: 2, reviewer: "Alex", detail: "Garlic, gas", review: { bud_smell: 8, broken_smell: 9, taste: 8, smoothness: 7, ash: 8, potency: 8, structure: 8, frost: 9, more: { breaks: "dust", off_smells: ["hay"], high: ["body", "sleepy"], lasts: "long" } }, notes: "Heavy, lasts about 3 hours." },
    ],
    expect: { kind: "current", stage: "Dried", plants: 4, zone: rack("A5") },
  },
  // In the jar for over a week, and nobody smoked it yet (T260).
  {
    label: "Ready to try", cutFrom: "Hunt 4", strain: HUNT, pheno: 4, plants: 2, origin: "clone", zone: cloneTray("B2"), start: { new: 130 },
    then: [
      { type: "rooted", ago: 120 },
      { type: "to_veg", ago: 118 },
      { type: "moved", ago: 118, zone: veg2("A1") },
      { type: "flipped", ago: 84 },
      { type: "moved", ago: 84, zone: flower2("B1") },
      { type: "harvested", ago: 20, grams: 980, weighedAs: "whole_plant" },
      { type: "moved", ago: 20, zone: rack("A6") },
      { type: "dry_done", ago: 9, grams: 201 },
    ],
    expect: { kind: "current", stage: "Dried", plants: 2, zone: rack("A6") },
  },
  {
    label: "Last summer", strain: PAST, pheno: 1, plants: 1, origin: "seed", zone: seedTray("B2"), start: { new: 290 },
    then: [
      { type: "to_veg", ago: 275 },
      { type: "moved", ago: 275, zone: veg1("B1") },
      { type: "flipped", ago: 245 },
      { type: "moved", ago: 245, zone: "Old tent · Shelf 1 · A1" },
      { type: "harvested", ago: 172, grams: 540, weighedAs: "fan_leaves_off" },
      { type: "moved", ago: 172, zone: rack("A6") },
      { type: "dry_done", ago: 160, grams: 128 },
      { type: "archived", ago: 150 },
      { type: "note", ago: 120, notes: "Cured well, smells like lemon peel." },
    ],
    expect: { kind: "archived", stage: "Archived", plants: 1, zone: rack("A6") },
  },
];

export const PARTS: SamplePart[] = [
  {
    from: SPLIT_LABEL, label: "Split A", plants: 4, zone: veg2("A2"),
    then: [
      { type: "flipped", ago: 30 },
      { type: "moved", ago: 30, zone: flower1("B3") },
    ],
    expect: { kind: "current", stage: "Flower", day: 31, plants: 4, zone: flower1("B3") },
  },
  {
    from: SPLIT_LABEL, label: "Split B", plants: 4, zone: veg2("B2"),
    expect: { kind: "current", stage: "Veg", day: 61, plants: 4, zone: veg2("B2") },
  },
  {
    from: SPLIT_LABEL, label: "Split C", plants: 2, zone: veg1("A4"),
    expect: { kind: "current", stage: "Veg", day: 61, plants: 2, zone: veg1("A4") },
  },
  // Made by the undone split, so they don't count. What's expected is only where they were put.
  {
    from: UNDONE_SPLIT_LABEL, label: "Undone A", plants: 3, zone: veg1("A1"),
    expect: { kind: "undone", stage: "Veg", plants: 3, zone: veg1("A1") },
  },
  {
    from: UNDONE_SPLIT_LABEL, label: "Undone B", plants: 3, zone: veg1("A2"),
    expect: { kind: "undone", stage: "Veg", plants: 3, zone: veg1("A2") },
  },
];

/** Past days only: a day's low and high are saved at noon UTC, which is still ahead on a US morning. */
type SampleReading = { room: string; ago: number; tempF: number; humidity: number; highF?: number; highHumidity?: number };

export const READINGS: SampleReading[] = [
  // The dried run's dry, days 22 to 10 ago.
  { room: "Drying room", ago: 21, tempF: 61.5, humidity: 62 },
  { room: "Drying room", ago: 18, tempF: 59.4, humidity: 57, highF: 63.1, highHumidity: 63 },
  { room: "Drying room", ago: 14, tempF: 60.2, humidity: 59 },
  // What's drying now.
  { room: "Drying room", ago: 2, tempF: 60.8, humidity: 61 },
  { room: "Drying room", ago: 1, tempF: 60.1, humidity: 60 },
  // Below its target 12 days ago, before the target changed, and above it 3 days ago (T86).
  { room: "Flower room 1", ago: 14, tempF: 79.2, humidity: 58 },
  { room: "Flower room 1", ago: 12, tempF: 70.1, humidity: 57 },
  { room: "Flower room 1", ago: 11, tempF: 78.4, humidity: 55 },
  { room: "Flower room 1", ago: 5, tempF: 71.3, humidity: 46, highF: 81.6, highHumidity: 54 },
  { room: "Flower room 1", ago: 3, tempF: 84.4, humidity: 52 },
  { room: "Flower room 1", ago: 2, tempF: 78.1, humidity: 49 },
  { room: "Flower room 1", ago: 1, tempF: 77.5, humidity: 48 },
  { room: "Veg room", ago: 5, tempF: 76.2, humidity: 60 },
];

/** What a room is kept at from a day on (T86). The flower room's changed, and the veg room's is cooler with the lights off. */
type SampleTarget = {
  room: string; ago: number; tempF: [number, number]; humidity: [number | null, number]; vpd?: [number, number]; dewPointF?: [number, number]; nightTempF?: [number, number];
};

export const TARGETS: SampleTarget[] = [
  { room: "Flower room 1", ago: 20, tempF: [72, 84], humidity: [50, 60], vpd: [1, 1.5] },
  { room: "Flower room 1", ago: 7, tempF: [70, 82], humidity: [null, 55], vpd: [1.1, 1.7] },
  { room: "Drying room", ago: 25, tempF: [58, 62], humidity: [55, 62], dewPointF: [44, 50] },
  // Cooler with the lights off (T245).
  { room: "Veg room", ago: 30, tempF: [74, 82], humidity: [55, 65], vpd: [0.8, 1.2], nightTempF: [66, 74] },
];

/** Light changes (T16). Flower room 2 has none, so its page asks or says nothing's logged. */
export const LIGHTS: { room: string; ago: number; hoursOn: number; onAt?: string }[] = [
  { room: "Clone room", ago: 60, hoursOn: 24 },
  { room: "Veg room", ago: 60, hoursOn: 18, onAt: "06:00" },
  { room: "Flower room 1", ago: 60, hoursOn: 18 },
  { room: "Flower room 1", ago: 40, hoursOn: 12 },
];

/** Reservoirs (T20): the days are how long ago. Table 2 went from one to the other. */
export const RESERVOIRS: {
  name: string;
  gallons: number;
  feeds: { room: string; table: string; ago: number }[];
  readings: { ago: number; ec: number; ph: number; tempF: number; fill?: { kind: "fill" | "top_up"; gallons: number; recipe?: string } }[];
}[] = [
  {
    name: "Reservoir 1",
    gallons: 50,
    feeds: [
      { room: "Flower room 1", table: "Table 1", ago: 60 },
      { room: "Flower room 1", table: "Table 2", ago: 20 },
    ],
    readings: [
      { ago: 15, ec: 2.1, ph: 5.8, tempF: 67, fill: { kind: "fill", gallons: 50, recipe: "Bloom, week 3" } },
      { ago: 8, ec: 2.4, ph: 5.8, tempF: 67, fill: { kind: "fill", gallons: 50, recipe: "Bloom, week 4" } },
      { ago: 3, ec: 2.3, ph: 5.7, tempF: 68, fill: { kind: "top_up", gallons: 10 } },
      { ago: 1, ec: 2.4, ph: 5.9, tempF: 68.5 },
    ],
  },
  { name: "Reservoir 2", gallons: 50, feeds: [{ room: "Flower room 1", table: "Table 2", ago: 60 }], readings: [] },
];

/** Recipes (T23). Week 3 was hidden since, but its fill keeps it. */
export const RECIPES: { name: string; isHidden?: boolean; products: [string, number, "g" | "ml"][] }[] = [
  { name: "Bloom, week 3", isHidden: true, products: [["Core", 1.8, "g"], ["Bloom", 3, "g"], ["Cleanse", 0.5, "ml"]] },
  { name: "Bloom, week 4", products: [["Core", 2, "g"], ["Bloom", 3.4, "g"], ["Cleanse", 0.5, "ml"]] },
  { name: "Veg", products: [["Core", 1.5, "g"], ["Grow", 2.5, "g"]] },
];

/** Veg room, watered by hand (T117). */
export const WATERING = {
  ago: 2, amount: 0.5, unit: "gal", measuredAs: "per_plant", recipe: "Veg", ec: 1.8, ph: 5.8, runoffEc: 2.1, runoffPh: 6,
} as const;

/** The sample programs (T24): a feed that's due today on a table in veg, and a spray rotation that isn't on one yet. */
export const PROGRAMS: { name: string; kind: "feeding" | "pest"; steps: { recipe?: string; name?: string; days: number }[]; on?: { room: string; table: string; startsAgo: number } }[] = [
  {
    name: "Veg feed", kind: "feeding",
    steps: [{ recipe: "Veg", days: 2 }, { recipe: "Veg", days: 2 }, { name: "Plain water", days: 2 }],
    // Its first turn is the watering above.
    on: { room: "Veg room", table: "Table 1", startsAgo: WATERING.ago },
  },
  { name: "Veg sprays", kind: "pest", steps: [{ name: "Neem oil", days: 4 }, { name: "Release ladybugs", days: 10 }] },
];

/** The sample run (T15): batches in flower on different days, one flip a guess, one split since, and two still in veg. */
export const RUN = {
  name: "Winter 1",
  batches: ["Flipped today", "Fixed flip", "Guessed flip", "Split A", "Veg run", "Guessed veg", "Auto 2"],
};

/**
 * The sample run's schedule (T17). Fixed flip is on flower day 22, so Defoliate is a day late on it and
 * done on Split A (day 31), and its pH check is due today and was missed yesterday.
 */
export const SCHEDULE = {
  name: "9 week flower",
  tasks: [
    { name: "Check pH and EC", countsFrom: "flower", day: 1, untilDay: 63, everyDays: 1, checkIn: "start" },
    { name: "Defoliate", countsFrom: "flower", day: 21, untilDay: null, everyDays: null, checkIn: "garden", training: "Defoliation" },
    { name: "Second defoliation", countsFrom: "flower", day: 38, untilDay: 44, everyDays: null, checkIn: "garden" },
    { name: "Take clones", countsFrom: "veg", day: 20, untilDay: 24, everyDays: null, checkIn: "garden" },
    { name: "Move to a bigger pot", countsFrom: "sown", day: 14, untilDay: 18, everyDays: null, checkIn: "end" },
  ],
  /** Which task was ticked on which batch, and how many days ago. */
  ticked: { task: "Defoliate", batch: "Split A", ago: 9 },
  /** How long the run has had it, and its batches have been in the run. */
  sinceAgo: 40,
  /** Its pH check, ticked every day from and up to so many days ago, but for these (T241). */
  checked: { from: 30, to: 2, missed: [5, 6], skipped: [12] },
} as const;

/** A run that's over, on the same schedule, to look back at (T244). */
export const PAST_RUN = {
  name: "Autumn 1",
  batches: ["Dried run"],
  /** Defoliate was done on flower day 23. Second defoliation was forgotten. */
  ticked: { task: "Defoliate", batch: "Dried run", ago: 64 },
  sinceAgo: 120,
  checked: { from: 86, to: 24, missed: [70, 41, 40], skipped: [55] },
  /** What the pH check was called until then. */
  renamed: { task: "Check pH and EC", was: "Check pH", ago: 60 },
} as const;

/** The sample hunt (T305): three strains, a control, and Gifted cut in flower with no backup. */
export const SAMPLE_HUNT = {
  name: "Winter hunt",
  batches: ["Fixed flip", "Guessed flip", "Late flower", "Gifted cut", "Auto 1"],
  controls: ["Late flower"],
};

// ---- Turning it into rows ----

export type SeedEvent = {
  id: string;
  type: EventType;
  occurredAt: Date;
  isEstimated: boolean;
  /** The zone's name. The script looks up its ID. */
  zone: string | null;
  lossCount: number | null;
  weightGrams: number | null;
  trimGrams: number | null;
  larfGrams: number | null;
  outGrams: number | null;
  meterReading: number | null;
  review: SmokeScores | null;
  reviewer: string | null;
  weighedAs: WeighedAs | null;
  heightCm: number | null;
  aspect: Aspect | null;
  detail: string | null;
  score: number | null;
  cloudyPercent: number | null;
  followsEventId: string | null;
  notes: string | null;
  /** Notes only (T61). */
  tagIds: string[];
  voidsEventId: string | null;
  replacesEventId: string | null;
};

export type SeedBatch = {
  id: string;
  label: string;
  strain: string;
  pheno: number;
  plants: number;
  isMother: boolean;
  motherBatchId: string | null;
  seedPopId: string | null;
  splitEventId: string | null;
  /** In the order they're logged, which is also the order to save them in. */
  events: SeedEvent[];
  expect: Expected;
};

/** `originals` go in before `parts`, which point at their split events. */
export type SeedPlan = { originals: SeedBatch[]; parts: SeedBatch[] };

/** The calendar day this many days before today. */
export function dayAgo({ today }: Clock, ago: number): string {
  return new Date(Date.parse(today) - ago * 86_400_000).toISOString().slice(0, 10);
}

function newEvent(type: EventType, occurredAt: Date, rest: Partial<SeedEvent> = {}): SeedEvent {
  return {
    id: crypto.randomUUID(), type, occurredAt, isEstimated: false, zone: null, lossCount: null,
    weightGrams: null, trimGrams: null, larfGrams: null, outGrams: null, meterReading: null, review: null, reviewer: null, weighedAs: null, heightCm: null, aspect: null, detail: null, score: null, cloudyPercent: null, followsEventId: null, notes: null, tagIds: [], voidsEventId: null, replacesEventId: null, ...rest,
  };
}

/** When an event on this day goes: like the app, no earlier than the batch's latest one that day. */
function timeOn(day: string, before: SeedEvent[], { timeZone }: Clock): Date {
  const picked = pickedTime(day, timeZone);
  if (picked.error !== undefined) throw new Error(picked.error);
  const sameDay = activeEvents(before)
    .filter((e) => dayIn(timeZone, e.occurredAt) === day)
    .map((e) => e.occurredAt.getTime());
  return new Date(Math.max(picked.occurredAt.getTime(), ...sameDay));
}

function voidOf(event: SeedEvent, reason: string | null): SeedEvent {
  return newEvent("voided", new Date(), { voidsEventId: event.id, notes: reason });
}

function addLater(events: SeedEvent[], step: Later, clock: Clock) {
  const { type, ago, loggedAgo, isGuess, undone } = step;
  const values = {
    zone: step.zone ?? null,
    lossCount: step.loss ?? null,
    weightGrams: step.grams ?? null,
    trimGrams: step.trimGrams ?? null,
    larfGrams: step.larfGrams ?? null,
    meterReading: step.meterReading ?? null,
    review: step.review ?? null,
    reviewer: step.reviewer ?? null,
    weighedAs: step.weighedAs ?? null,
    heightCm: step.inches === undefined ? null : Math.round(step.inches * 254) / 100,
    aspect: step.aspect ?? null,
    detail: step.detail ?? null,
    score: step.score ?? null,
    cloudyPercent: step.cloudyPercent ?? null,
    followsEventId: type === "follow_up" ? events.findLast((e) => followable(e))!.id : null,
    notes: step.notes ?? null,
    tagIds: READY_TAGS.filter((t) => step.tags?.includes(t.name)).map((t) => t.id),
  };
  const first = newEvent(type, timeOn(dayAgo(clock, loggedAgo ?? ago), events, clock), values);
  events.push(first);
  if (undone) events.push(voidOf(first, undone));
  if (loggedAgo === undefined) {
    if (isGuess) throw new Error(`${type}: only a fixed date can be a guess.`);
    return;
  }
  events.push(voidOf(first, "Wrong day."));
  const fixed = newEvent(type, timeOn(dayAgo(clock, ago), events, clock), { ...values, replacesEventId: first.id });
  const known = isGuess ? knownDate({ kind: "ago", days: ago }, clock.timeZone) : undefined;
  if (known?.error !== undefined) throw new Error(known.error);
  events.push(known ? withGuess(fixed, known.guess) : fixed);
}

function stepDate(clock: Clock, known: Known | undefined): StepDate {
  if (known === undefined) return { kind: "unknown" };
  if (typeof known === "number") return { kind: "date", day: dayAgo(clock, known) };
  return { kind: "weeks", weeks: known.guessWeeks };
}

function startEvents(sample: SampleBatch, clock: Clock): SeedEvent[] {
  const { start, origin, zone } = sample;
  const strain = STRAINS.find((s) => s.name === sample.strain);
  if (!strain) throw new Error(`${sample.label}: no strain called ${sample.strain}.`);
  const first = firstEvents({
    steps:
      "new" in start
        ? { kind: "new", day: dayAgo(clock, start.new) }
        : {
            kind: "existing",
            stage: start.existing,
            dates: {
              start: stepDate(clock, start.start),
              rooted: stepDate(clock, start.rooted),
              to_veg: stepDate(clock, start.veg),
              flower: stepDate(clock, start.flower),
              harvest: stepDate(clock, undefined),
              zone: stepDate(clock, start.zone),
            },
          },
    origin,
    isAutoflower: strain.isAutoflower,
    timeZone: clock.timeZone,
  });
  if (first.error !== undefined) throw new Error(`${sample.label}: ${first.error}`);
  return first.events.map(({ type, occurredAt, ...rest }) =>
    newEvent(type, occurredAt, { ...rest, zone: type === "moved" ? zone : null }),
  );
}

/** Works out every batch and its events, with dates counted back from the clock's today. */
export function buildSeed(clock: Clock): SeedPlan {
  const popIds = new Map<string, string>();
  const splits = new Map<string, SeedEvent>();

  const originals = BATCHES.map((sample): SeedBatch => {
    const events = startEvents(sample, clock);
    for (const step of sample.then ?? []) {
      if ("split" in step) {
        const split = newEvent("split", timeOn(dayAgo(clock, step.split), events, clock));
        splits.set(sample.label, split);
        events.push(split);
        if (step.undone) events.push(voidOf(split, null));
      } else if ("undo" in step) {
        const mistake = activeEvents(events).findLast((e) => e.type === step.undo);
        if (!mistake) throw new Error(`${sample.label}: no ${step.undo} to undo.`);
        events.push(voidOf(mistake, step.reason));
      } else {
        addLater(events, step, clock);
      }
    }
    if (sample.pop && !popIds.has(sample.pop)) popIds.set(sample.pop, crypto.randomUUID());
    return {
      id: crypto.randomUUID(),
      label: sample.label,
      strain: sample.strain,
      pheno: sample.pheno,
      plants: sample.plants,
      isMother: sample.isMother ?? false,
      motherBatchId: null,
      seedPopId: sample.pop ? popIds.get(sample.pop)! : null,
      splitEventId: null,
      events,
      expect: sample.expect,
    };
  });

  for (const { label, cutFrom } of BATCHES) {
    if (!cutFrom) continue;
    const mother = originals.find((b) => b.label === cutFrom);
    if (!mother) throw new Error(`${label}: no batch called ${cutFrom}.`);
    originals.find((b) => b.label === label)!.motherBatchId = mother.id;
  }

  const parts = PARTS.map((part): SeedBatch => {
    const split = splits.get(part.from);
    const original = originals.find((b) => b.label === part.from);
    if (!split || !original) throw new Error(`${part.label}: ${part.from} wasn't split.`);
    const events = [newEvent("moved", split.occurredAt, { zone: part.zone })];
    for (const step of part.then ?? []) addLater(events, step, clock);
    return {
      id: crypto.randomUUID(),
      label: part.label,
      strain: original.strain,
      pheno: original.pheno,
      plants: part.plants,
      isMother: false,
      motherBatchId: null,
      seedPopId: null,
      splitEventId: split.id,
      events,
      expect: part.expect,
    };
  });

  return { originals, parts };
}

// ---- Checking it ----

export type SavedBatch = { id: string; startingPlantCount: number; splitEventId: string | null };
export type SavedEvent = Omit<SeedEvent, "zone" | "tagIds"> & { batchId: string; zoneId: string | null };

/**
 * What's different from what each sample batch says the app should show, worked out like loadBatches
 * does. `events` are sorted by occurredAt, then createdAt. `zoneNames` gives each zone ID's name.
 */
export function seedProblems(
  plan: SeedPlan,
  saved: { batches: SavedBatch[]; events: SavedEvent[]; zoneNames: Map<string, string> },
  clock: Clock,
): string[] {
  const active = activeEvents(saved.events);
  const voided = new Set(saved.events.map((e) => e.voidsEventId));
  const problems: string[] = [];

  for (const { id, label, expect } of [...plan.originals, ...plan.parts]) {
    const batch = saved.batches.find((b) => b.id === id);
    if (!batch) {
      problems.push(`${label}: not saved.`);
      continue;
    }
    const own = active.filter((e) => e.batchId === id);
    const originalId = saved.events.find((e) => e.id === batch.splitEventId)?.batchId;
    const original = active.filter((e) => e.batchId === originalId);
    const history = [...carriedOver(original), ...own];
    const status = batchStatus(batch.startingPlantCount, history);
    const startedAt = stageStartedAt(history);
    const isUndone = batch.splitEventId !== null && voided.has(batch.splitEventId);
    const kind = isUndone
      ? "undone"
      : own.some((e) => e.type === "split")
        ? "split"
        : status.stage === "Archived"
          ? "archived"
          : "current";
    const got: Record<string, unknown> = {
      kind,
      stage: status.stage,
      plants: status.plantCount,
      zone: status.zoneId && saved.zoneNames.get(status.zoneId),
    };
    const want: Record<string, unknown> = {
      kind: expect.kind, stage: expect.stage, plants: expect.plants, zone: expect.zone,
    };
    // A batch from an undone split has no days of its own.
    if (!isUndone) {
      got.day = startedAt && status.stage && hasDayCount(status.stage) ? dayNumber(startedAt, clock) : undefined;
      want.day = expect.day;
      got.isEstimated = isStageStartEstimated(history);
      want.isEstimated = expect.isEstimated ?? false;
      got.isRooted = status.isRooted;
      want.isRooted = expect.isRooted ?? false;
    }
    for (const key of Object.keys(want)) {
      if (got[key] !== want[key]) problems.push(`${label}: ${key} is ${got[key]}, expected ${want[key]}.`);
    }
  }
  return problems;
}

/** Why the database can't take the sample, from its row counts (COUNTS_SQL). Empty if it can. */
export function notEmptyProblems(counts: Map<string, number>): string[] {
  const problems: string[] = [];
  if (!counts.has("public.events") || !counts.has("public.readings")) {
    problems.push("Some tables are missing.");
  }
  for (const [name, count] of counts) {
    if (!name.startsWith("public.")) continue;
    // The migrations add the default user and the ready-made tags.
    const allowed = name === "public.users" ? 1 : name === "public.note_tags" ? READY_TAGS.length : 0;
    if (count !== allowed) problems.push(`${name.slice(7)} has ${count} rows, but it should have ${allowed}.`);
  }
  return problems;
}

/** What to do with the options typed, or why not. */
export function readOptions(
  args: string[],
  env: Record<string, string | undefined>,
): { failBeforeCommit: boolean; error?: undefined } | { error: string } {
  // Without the "--", npm keeps the option for itself and the seed would save for real.
  if (env.npm_config_fail_before_commit !== undefined) {
    return { error: "Put -- before the option: npm run db:seed -- --fail-before-commit" };
  }
  const unknown = args.filter((a) => a !== "--fail-before-commit");
  if (unknown.length > 0) return { error: `Unknown option: ${unknown.join(", ")}` };
  return { failBeforeCommit: args.length > 0 };
}

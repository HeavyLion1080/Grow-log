import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existingEvents } from "../app/batches/existing-steps.ts";
import { emptyProblems, planImport, proofRoomProblem, readNumberList, testFileRefusal } from "./import-plan.mts";
import type { CellValue, Workbook } from "./xlsx.mts";

const clock = { today: "2026-12-17", timeZone: "America/New_York" };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-17T17:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const ROOMS = ["Room", "Room type", "Table", "Rows (letters)", "Columns (numbers)", "Zones", "Which real spot is A1", "Notes", "Entered on live"];
const STRAINS = ["Strain", "Breeder", "Cross (optional)", "Came from", "Autoflower", "Pheno numbers you add by hand", "How many phenos by hand", "Keepers", "Phenos go in with", "Notes", "Entered on live"];
const BATCHES = ["Label (same as tag)", "Strain", "Pheno #", "Enter with", "Plants", "Mother", "Room", "Table", "Zone", "Stage now", "Seed or clone", "Sown together", "Start date (sown/cloned)", "Start is", "Rooted date", "Rooted is", "To-veg date", "To-veg is", "Flip date (autos: first pistils)", "Flip is", "In this zone since", "Zone date is"];

type BatchInput = Partial<Record<(typeof BATCHES)[number], CellValue>>;

function batch(values: BatchInput): CellValue[] {
  return BATCHES.map((h) => values[h] ?? null);
}

// Spreadsheet serial numbers, as the export gives dates.
const OCT_1 = 46296;
const OCT_30 = 46325;
const NOV_20 = 46346;

function flowerPlant(label: string, pheno: number, extra: BatchInput = {}): CellValue[] {
  return batch({
    "Label (same as tag)": label,
    Strain: "GMO",
    "Pheno #": pheno,
    "Enter with": "Add batch",
    Plants: 1,
    Mother: "No",
    Room: "Flower room",
    Table: "Table 1",
    Zone: "A1",
    "Stage now": "Flower",
    "Seed or clone": "Seed",
    "Sown together": "GMO pop",
    "Start is": "Unknown",
    "To-veg date": OCT_1,
    "To-veg is": "Guess",
    "Flip date (autos: first pistils)": OCT_30,
    "Flip is": "Exact",
    "Zone date is": "Unknown",
    ...extra,
  });
}

function clone(label: string, pheno: number, extra: BatchInput = {}): CellValue[] {
  return batch({
    "Label (same as tag)": label,
    Strain: "GMO",
    "Pheno #": pheno,
    "Enter with": "Add batch",
    Plants: 1,
    Mother: "No",
    Room: "Veg room",
    Table: "Shelf",
    Zone: "B2",
    "Stage now": "Veg",
    "Seed or clone": "Clone",
    "Start date (sown/cloned)": OCT_1,
    "Start is": "Exact",
    "Rooted is": "Unknown",
    "To-veg date": NOV_20,
    "To-veg is": "Guess",
    "Zone date is": "Unknown",
    ...extra,
  });
}

function sheet({
  rooms,
  strains,
  batches,
  totals,
}: {
  rooms?: CellValue[][];
  strains?: CellValue[][];
  batches?: CellValue[][];
  totals?: Record<string, number>;
} = {}): Workbook {
  const roomRows = rooms ?? [
    ["Flower room", "Flower", "Table 1", 2, 2],
    ["Veg room", "Veg", "Shelf", 2, 3],
  ];
  const strainRows = strains ?? [["GMO", "Garden of Green", null, "Seed", "No", "1-2", 2, null, "Add phenos (real numbers)"]];
  const batchRows = batches ?? [flowerPlant("GMO-1", 1), flowerPlant("GMO-2", 2, { Zone: "A2" }), clone("GMO-1c", 1), clone("GMO-2c", 2)];
  const count = {
    Rooms: 2,
    Tables: 2,
    Zones: 10,
    Strains: 1,
    "Phenos (by hand + one per popped seed)": 2,
    "Batches (one per popped seed)": 4,
    Plants: 4,
    "Mother batches": 0,
    ...totals,
  };
  return {
    date1904: false,
    sheets: new Map<string, CellValue[][]>([
      ["How to fill", [["T14 grow entry sheet"]]],
      ["Rooms", [ROOMS, ["EXAMPLE Flower room 1", "Flower", "Table 1", 2, 4], ...roomRows]],
      ["Strains", [STRAINS, ["EXAMPLE Gelato 41", "Cookies", null, "Clone", "No", "3", 1, "3", "Add phenos (real numbers)"], ...strainRows]],
      ["Batches", [BATCHES, batch({ "Label (same as tag)": "EXAMPLE G41-3 Oct clones", Strain: "EXAMPLE Gelato 41" }), ...batchRows]],
      ["Totals", [["What", "From this sheet", "On live (you fill in)", "Same?"], ...Object.entries(count).map(([k, v]) => [k, v])]],
    ]),
  };
}

describe("planImport", () => {
  it("plans rooms, strains, phenos and batches, skipping the EXAMPLE rows", () => {
    const { plan, problems, warnings } = planImport(sheet(), clock);
    expect(problems).toEqual([]);
    expect(warnings).toEqual([]);
    expect(plan!.rooms.map((r) => [r.name, r.type, r.tables.length])).toEqual([
      ["Flower room", "flower", 1],
      ["Veg room", "veg", 1],
    ]);
    expect(plan!.strains.map((s) => [s.name, s.phenoRows.map((p) => p.number)])).toEqual([["GMO", [1, 2]]]);
    expect(plan!.counts).toMatchObject({ rooms: 2, tables: 2, zones: 10, strains: 1, phenos: 2, batches: 4, plants: 4 });
  });

  it("saves the same events as the Add batch form for a plant that's already growing", () => {
    const { plan } = planImport(sheet(), clock);
    const flower = plan!.batches.find((b) => b.label === "GMO-1")!;
    // On the form: sown "Don't know", veg about 77 days ago, flipped on Oct 30, zone "Don't know".
    const form = existingEvents({
      stage: "Flower",
      origin: "seed",
      isAutoflower: false,
      dates: {
        start: { kind: "unknown" },
        rooted: { kind: "unknown" },
        to_veg: { kind: "ago", days: 77 },
        flower: { kind: "date", day: "2026-10-30" },
        zone: { kind: "unknown" },
      },
      timeZone: clock.timeZone,
    });
    expect(flower.events).toEqual(form.events);
    expect(flower.events.map((e) => e.type)).toEqual(["sown", "to_veg", "flipped", "moved"]);
    expect(flower.events.find((e) => e.type === "to_veg")).toMatchObject({
      isEstimated: true,
      notes: "Estimated as 77 days before 2026-12-17.",
    });
  });

  it("gives seed plants with the same Sown together name one seed pop, and clones none", () => {
    const { plan } = planImport(sheet(), clock);
    expect(plan!.seedPops).toEqual([{ key: "name:gmo pop", name: "GMO pop", strain: "GMO", rows: [3, 4] }]);
    const pops = plan!.batches.map((b) => [b.label, b.seedPop]);
    expect(pops).toEqual([
      ["GMO-1", "name:gmo pop"],
      ["GMO-2", "name:gmo pop"],
      ["GMO-1c", undefined],
      ["GMO-2c", undefined],
    ]);
  });

  it("lists every problem, with the row it's on", () => {
    const { plan, problems } = planImport(
      sheet({
        batches: [
          flowerPlant("GMO-1", 1, { Zone: "C9" }),
          flowerPlant("GMO-2", 2, { "Flip date (autos: first pistils)": null, "Flip is": "Unknown" }),
          clone("GMO-1", 1),
          clone("Mystery", 1, { Strain: "Bubba" }),
          clone("GMO-2c", 3),
          clone("GMO-3c", 2, { Table: "Shelf 9" }),
        ],
      }),
      clock,
    );
    expect(plan).toBeUndefined();
    expect(problems).toEqual([
      "Batches row 3 (GMO-1): zone C9 isn't on Flower room · Table 1 (A1 to B2).",
      "Batches row 4 (GMO-2): The flip date is needed. A rough number of days or weeks ago is fine.",
      "Batches row 5 (GMO-1): the same label is on row 3.",
      'Batches row 6 (Mystery): the strain "Bubba" isn\'t on the Strains tab.',
      'Batches row 8 (GMO-3c): Veg room has no table "Shelf 9" on the Rooms tab.',
      "Batches row 7 (GMO-2c): GMO #3 isn't on the Strains tab or made by a Pop seeds row.",
    ]);
  });

  it("checks the dates the way the form does", () => {
    const { problems } = planImport(
      sheet({
        batches: [
          flowerPlant("GMO-1", 1, { "Flip is": null }),
          flowerPlant("GMO-2", 2, { "To-veg is": "Exact", "To-veg date": null }),
          clone("GMO-1c", 1, { "Start date (sown/cloned)": "soon", "To-veg date": 46400, "To-veg is": "Exact" }),
          clone("GMO-2c", 2, { "To-veg date": OCT_1 - 1, "To-veg is": "Exact" }),
        ],
      }),
      clock,
    );
    expect(problems).toEqual([
      "Batches row 3 (GMO-1): say whether the flip date is Exact, Guess or Unknown.",
      "Batches row 4 (GMO-2): the to-veg date is Exact but has no date.",
      'Batches row 5 (GMO-1c): the start date "soon" isn\'t a date.',
      "Batches row 5 (GMO-1c): the to-veg date 2027-01-13 is in the future.",
      "Batches row 6 (GMO-2c): The veg date can't be before the cloned date.",
    ]);
  });

  it("keeps a seed pop to one strain and to seed plants", () => {
    const { problems } = planImport(
      sheet({
        strains: [
          ["GMO", "Garden of Green", null, "Seed", "No", "1-2", 2, null, "Add phenos"],
          ["Runtz", "Cookies", null, "Seed", "No", "1", 1, null, "Add phenos"],
        ],
        batches: [
          flowerPlant("GMO-1", 1),
          flowerPlant("R-1", 1, { Strain: "Runtz" }),
          clone("GMO-1c", 1, { "Sown together": "GMO pop" }),
        ],
      }),
      clock,
    );
    expect(problems).toEqual([
      'Batches row 4 (R-1): "GMO pop" is GMO on row 3. One seed pop is one strain.',
      'Batches row 5 (GMO-1c): "Sown together" is only for seed plants, but this is a clone.',
    ]);
  });

  it("keeps the known sown dates of one seed pop on one day", () => {
    const { problems } = planImport(
      sheet({
        batches: [
          flowerPlant("GMO-1", 1, { "Start date (sown/cloned)": OCT_1 - 30, "Start is": "Exact" }),
          flowerPlant("GMO-2", 2, { "Start date (sown/cloned)": OCT_1 - 29, "Start is": "Guess" }),
          clone("GMO-1c", 1),
          clone("GMO-2c", 2),
        ],
      }),
      clock,
    );
    expect(problems).toEqual([
      'Batches row 4 (GMO-2): "GMO pop" was sown on 2026-09-01 on row 3, but this row says 2026-09-02. One seed pop is sown on one day.',
    ]);
  });

  it("reports a pop across two strains with the row's other problems", () => {
    const { problems } = planImport(
      sheet({
        strains: [
          ["GMO", "Garden of Green", null, "Seed", "No", "1-2", 2, null, "Add phenos"],
          ["Runtz", "Cookies", null, "Seed", "No", "1", 1, null, "Add phenos"],
        ],
        batches: [flowerPlant("GMO-1", 1), flowerPlant("R-1", 1, { Strain: "Runtz", Zone: "C9" })],
      }),
      clock,
    );
    expect(problems).toEqual([
      "Batches row 4 (R-1): zone C9 isn't on Flower room · Table 1 (A1 to B2).",
      'Batches row 4 (R-1): "GMO pop" is GMO on row 3. One seed pop is one strain.',
    ]);
  });

  it("lets Pop seeds rows make their own phenos, and refuses one that's already listed", () => {
    const popRow = (label: string, pheno: number) =>
      flowerPlant(label, pheno, { "Enter with": "Pop seeds", "Sown together": null, Strain: "Runtz" });
    const strains = [
      ["GMO", "Garden of Green", null, "Seed", "No", "1-2", 2, null, "Add phenos"],
      ["Runtz", "Cookies", null, "Seed", "No", "1", 1, null, "Both"],
    ];
    const ok = planImport(
      sheet({
        strains,
        batches: [popRow("R-2", 2), popRow("R-3", 3), clone("R-2c", 2, { Strain: "Runtz" })],
        totals: { Strains: 2, "Phenos (by hand + one per popped seed)": 5, "Batches (one per popped seed)": 3, Plants: 3 },
      }),
      clock,
    );
    expect(ok.problems).toEqual([]);
    expect(ok.plan!.strains.find((s) => s.name === "Runtz")!.phenoRows.map((p) => p.number)).toEqual([1, 2, 3]);
    // Each Pop seeds row is one form, so one pop.
    expect(ok.plan!.seedPops.map((p) => p.rows)).toEqual([[3], [4]]);

    const clash = planImport(sheet({ strains, batches: [popRow("R-1", 1), popRow("R-1b", 1)] }), clock);
    expect(clash.problems).toContain(
      "Batches row 3 (R-1): Runtz #1 is on the Strains tab, but a Pop seeds row makes a new pheno.",
    );
  });

  it("takes the expected counts from the Totals tab", () => {
    const { problems } = planImport(sheet({ totals: { Plants: 53 } }), clock);
    expect(problems).toEqual(["The Totals tab says 53 plants, but the other tabs make 4."]);
  });

  it("refuses a Totals tab with the same line twice", () => {
    const wb = sheet();
    wb.sheets.get("Totals")!.push(["Plants (again)", 4]);
    expect(planImport(wb, clock).problems).toEqual(["The Totals tab has plants on more than one row."]);
  });

  it("refuses a sheet with a missing or renamed column", () => {
    const wb = sheet();
    wb.sheets.set("Batches", [BATCHES.map((h) => (h === "Zone" ? "Spot" : h))]);
    expect(planImport(wb, clock).problems).toEqual(['The Batches tab has no "zone" column on row 1.']);
  });

  it("checks the Rooms and Strains tabs with the app's own rules", () => {
    const { problems } = planImport(
      sheet({
        rooms: [
          ["Flower room", "Flower", "Table 1", 2, 2],
          ["Veg room", "Mother", "Shelf", 27, 3],
        ],
        strains: [["GMO", "", null, "Seed", "No", "1-2", 3, "5", "Add phenos"]],
      }),
      clock,
    );
    expect(problems.slice(0, 3)).toEqual([
      "Rooms row 4: pick a room type: clone, veg, flower, or drying.",
      "Rooms row 4: A table can't have more than 26 rows.",
      "Strains row 3: Breeder is required.",
    ]);
  });

  it("warns about a seed plant without a clone", () => {
    const { warnings } = planImport(
      sheet({
        batches: [flowerPlant("GMO-1", 1), flowerPlant("GMO-2", 2), clone("GMO-1c", 1)],
        totals: { "Batches (one per popped seed)": 3, Plants: 3 },
      }),
      clock,
    );
    expect(warnings).toEqual(["GMO #2 has a seed plant but no clone."]);
  });
});

describe("readNumberList", () => {
  it("reads numbers and ranges", () => {
    expect(readNumberList("1-3, 7")).toEqual(["1", "2", "3", "7"]);
    expect(readNumberList(12)).toEqual(["12"]);
    expect(readNumberList(null)).toEqual([]);
  });
});

describe("emptyProblems", () => {
  const counts = (extra: Record<string, number> = {}) =>
    new Map(Object.entries({ "public.rooms": 1, "public.tables": 1, "public.zones": 8, "public.users": 1, "public.strains": 0, "public.batches": 0, "public.events": 0, "drizzle.__drizzle_migrations": 21, ...extra }));

  it("accepts only the proof room, its table and zones, and the user", () => {
    expect(emptyProblems(counts())).toEqual([]);
  });

  it("refuses anything else, so a second run adds nothing", () => {
    expect(emptyProblems(counts({ "public.strains": 10, "public.tables": 4 }))).toEqual([
      "tables has 4 rows, but it should have 1.",
      "strains has 10 rows, but it should have 0.",
    ]);
  });
});

describe("testFileRefusal", () => {
  it("keeps a test copy of the sheet off every database but dev", () => {
    expect(testFileRefusal("backups/entry-sheet-TEST.xlsx", true)).toBeUndefined();
    expect(testFileRefusal("backups\\entry-sheet-TEST.xlsx", false)).toMatch(/only go into dev/);
    expect(testFileRefusal("test entry.xlsx", false)).toMatch(/only go into dev/);
    expect(testFileRefusal("backups/test/entry.xlsx", false)).toBeUndefined();
  });

  it("lets the real sheet go anywhere, also with a name like latest", () => {
    expect(testFileRefusal("backups/entry-sheet.xlsx", false)).toBeUndefined();
    expect(testFileRefusal("backups/latest-entry.xlsx", false)).toBeUndefined();
  });
});

describe("proofRoomProblem", () => {
  it("matches the proof room against the Rooms tab", () => {
    const { plan } = planImport(sheet(), clock);
    const table = { name: "table 1", grid: { rows: 2, columns: 2 } };
    expect(proofRoomProblem(plan!, { room: { name: "FLOWER ROOM", type: "flower" }, table })).toBeUndefined();
    expect(proofRoomProblem(plan!, { room: { name: "Flower room", type: "veg" }, table })).toBe(
      "The proof room is a veg room, but the Rooms tab says flower.",
    );
    expect(
      proofRoomProblem(plan!, { room: { name: "Flower room", type: "flower" }, table: { ...table, grid: { rows: 1, columns: 4 } } }),
    ).toBe('The proof room\'s table "table 1" is 1 rows of 4, but the Rooms tab says 2 of 2.');
  });
});

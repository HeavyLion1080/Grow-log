import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existingEvents } from "../batches/existing-steps";
import { MAX_IMPORT, planImport, readNumberList } from "./import-plan";
import type { CellValue, Workbook } from "./xlsx";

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
        harvest: { kind: "unknown" },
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
      "Batches row 5 (GMO-1): GMO #1 has the same label on row 3.",
      'Batches row 6 (Mystery): the strain "Bubba" isn\'t on the Strains tab.',
      'Batches row 8 (GMO-3c): Veg room has no table "Shelf 9" on the Rooms tab.',
      "Batches row 7 (GMO-2c): GMO #3 isn't on the Strains tab or made by a Pop seeds row.",
    ]);
  });

  it("checks the dates the way the form does", () => {
    const { problems } = planImport(
      sheet({
        batches: [
          flowerPlant("GMO-1", 1, { "Flip is": "Maybe" }),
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
      "Batches row 5 (GMO-1c): the to-veg date Jan 13, 2027 is in the future.",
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
      'Batches row 4 (GMO-2): "GMO pop" was sown on Sep 1, 2026 on row 3, but this row says Sep 2, 2026. One seed pop is sown on one day.',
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

  it("needs no Totals tab, and none of the columns only the first grow's sheet had", () => {
    const wb = sheet();
    wb.sheets.delete("Totals");
    const drop = (tab: string, names: string[]) => {
      const rows = wb.sheets.get(tab)!;
      const at = names.map((n) => (rows[0] as string[]).indexOf(n));
      wb.sheets.set(tab, rows.map((cells) => cells.filter((_, i) => !at.includes(i))));
    };
    drop("Batches", ["Enter with", "Mother", "Sown together"]);
    drop("Strains", ["Pheno numbers you add by hand", "How many phenos by hand", "Phenos go in with", "Keepers", "Autoflower", "Cross (optional)"]);
    const { plan, problems } = planImport(wb, clock);
    expect(problems).toEqual([]);
    // The phenos come from the Batches tab.
    expect(plan!.strains[0].phenoRows).toEqual([1, 2].map((number) => ({ number, isKeeper: false })));
    expect(plan!.batches).toHaveLength(4);
  });

  it("keeps a keeper that only the Batches tab has, and refuses one that's nowhere", () => {
    const strain = (keepers: string) => [["GMO", "Garden of Green", null, "Seed", "No", null, null, keepers, null]];
    const auto = [1, 2].map((n) => flowerPlant(`GMO-${n}`, n, { "Enter with": null }));
    const totals = { "Batches (one per popped seed)": 2, Plants: 2 };
    const ok = planImport(sheet({ strains: strain("#2"), batches: auto, totals }), clock);
    expect(ok.problems).toEqual([]);
    expect(ok.plan!.strains[0].phenoRows).toEqual([
      { number: 1, isKeeper: false },
      { number: 2, isKeeper: true },
    ]);
    expect(planImport(sheet({ strains: strain("5"), batches: auto, totals }), clock).problems).toEqual([
      "Strains row 3: keeper #5 isn't one of its phenos or on the Batches tab.",
    ]);
  });

  it("refuses a date the stage can't have, instead of dropping it", () => {
    const { problems } = planImport(
      sheet({
        batches: [
          flowerPlant("GMO-1", 1, { "Rooted date": OCT_1, "Rooted is": "Exact" }),
          clone("GMO-1c", 1, { "Flip date (autos: first pistils)": NOV_20, "Flip is": "Exact" }),
          clone("GMO-2c", 2, { "Stage now": "Clone" }),
        ],
      }),
      clock,
    );
    expect(problems).toEqual([
      "Batches row 3 (GMO-1): it has a rooted date, but it's from seed. Clear the date.",
      "Batches row 4 (GMO-1c): it has a flip date, but Stage now is Veg. Clear the date or fix the stage.",
      "Batches row 5 (GMO-2c): it has a to-veg date, but Stage now is Clone. Clear the date or fix the stage.",
    ]);
  });

  it("refuses a number of days typed as a date, and a wrong century", () => {
    const { problems } = planImport(
      sheet({
        batches: [
          flowerPlant("GMO-1", 1, { "Flip date (autos: first pistils)": 21 }),
          flowerPlant("GMO-2", 2, { "Flip date (autos: first pistils)": "1926-10-30" }),
        ],
      }),
      clock,
    );
    expect(problems).toEqual([
      'Batches row 3 (GMO-1): the flip date "21" reads as Jan 20, 1900, more than 10 years ago. Type a date, e.g. 2026-12-17.',
      'Batches row 4 (GMO-2): the flip date "1926-10-30" reads as Oct 30, 1926, more than 10 years ago. Type a date, e.g. 2026-12-17.',
    ]);
  });

  it("reads #12 as a pheno number, and refuses one the database would", () => {
    const { problems } = planImport(
      sheet({
        batches: [flowerPlant("a", 1, { "Pheno #": "#1" }), flowerPlant("b", 10000), flowerPlant("c", 1, { "Pheno #": "1e2" })],
      }),
      clock,
    );
    expect(problems).toEqual([
      "Batches row 4 (b): Pheno numbers go up to #9999.",
      'Batches row 5 (c): Pheno number "1e2" must be a whole number of 1 or more.',
    ]);
  });

  it("lets two phenos have the same label", () => {
    const { problems } = planImport(
      sheet({ batches: [flowerPlant("A", 1), flowerPlant("A", 2, { Zone: "A2" }), clone("a", 1), clone("B", 2)] }),
      clock,
    );
    expect(problems).toEqual(["Batches row 5 (a): GMO #1 has the same label on row 3."]);
  });

  it("names the example rows it left out", () => {
    expect(planImport(sheet(), clock).skipped).toEqual([
      "Rooms row 2 (EXAMPLE Flower room 1)",
      "Strains row 2 (EXAMPLE Gelato 41)",
      "Batches row 2 (EXAMPLE G41-3 Oct clones)",
    ]);
  });

  it("warns once about every row of the same pheno, stage and zone (T197)", () => {
    const { problems, warnings } = planImport(
      sheet({
        batches: [
          flowerPlant("x", 1),
          flowerPlant("y", 1),
          flowerPlant("z", 1),
          clone("c", 2),
          clone("d", 2),
          clone("e", 2, { Zone: "B1" }),
        ],
        totals: { "Batches (one per popped seed)": 6, Plants: 6 },
      }),
      clock,
    );
    expect(problems).toEqual([]);
    expect(warnings).toEqual([
      "Batches row 3 (x), row 4 (y) and row 5 (z) are all GMO #1, in flower, in Flower room · Table 1 · A1. Is it one batch typed twice?",
      "Batches row 6 (c) and row 7 (d) are both GMO #2, in veg, in Veg room · Shelf · B2. Is it one batch typed twice?",
    ]);
  });

  it("warns about a number far past the others, which pops would go on after", () => {
    const { warnings } = planImport(
      sheet({
        strains: [["GMO", "Garden of Green", null, "Seed", "No", null, null, null, null]],
        batches: [flowerPlant("a", 1, { "Enter with": null }), flowerPlant("b", 1700, { "Enter with": null })],
        totals: { "Batches (one per popped seed)": 2, Plants: 2 },
      }),
      clock,
    );
    expect(warnings).toEqual([expect.stringMatching(/^GMO #1700 is far past/)]);
  });

  it("says which columns it doesn't read, instead of dropping them", () => {
    const wb = sheet();
    const rows = wb.sheets.get("Strains")!;
    wb.sheets.set("Strains", rows.map((cells) => cells.map((c) => (c === "Autoflower" ? "Auto" : c))));
    expect(planImport(wb, clock).warnings).toEqual([
      'The Strains tab\'s "Auto" column isn\'t one the import reads, so nothing in it goes in.',
    ]);
  });

  it("refuses a formula that failed, instead of reading it as blank", () => {
    const { problems } = planImport(
      sheet({ batches: [clone("GMO-1c", 1, { "Start date (sown/cloned)": "#N/A", "Start is": null }), clone("GMO-2c", 2)] }),
      clock,
    );
    expect(problems[0]).toBe(
      'Batches row 3: "Start date (sown/cloned)" shows #N/A, a mistake in a formula. Type the value.',
    );
  });

  it("warns once per pheno about clones cut after the seed plant flowered", () => {
    const late = { "Stage now": "Clone", "Start date (sown/cloned)": NOV_20, "To-veg date": null, "To-veg is": null };
    const { warnings } = planImport(
      sheet({
        batches: [flowerPlant("GMO-1", 1), clone("c1", 1, late), clone("c2", 1, { ...late, Zone: "A1" }), clone("GMO-2c", 2)],
      }),
      clock,
    );
    expect(warnings).toEqual([
      "GMO #1: c1 (cut Nov 20, 2026) and 1 more were cut after GMO-1 flowered on Oct 30, 2026.",
    ]);
  });

  it("says so when there's too much, or something too far out to read", () => {
    const many = Array.from({ length: MAX_IMPORT.batches + 1 }, (_, i) => flowerPlant(`p${i}`, 1));
    expect(planImport(sheet({ batches: many }), clock).problems).toEqual([
      "The Batches tab has 1001 rows. One import takes up to 1000.",
    ]);
    expect(planImport({ ...sheet(), tooFar: new Map([["Batches", "B5000"]]) }, clock).problems).toEqual([
      "The Batches tab has something in B5000, which is too far out to read. Clear it.",
    ]);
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
      "Rooms row 4: pick a room type: clone, veg, flower, drying, or freezer.",
      "Rooms row 4: A table can't have more than 26 rows.",
      "Strains row 3: Breeder is required.",
    ]);
  });

  it("warns about phenos with no batch", () => {
    const { warnings } = planImport(
      sheet({
        batches: [flowerPlant("GMO-1", 1), clone("GMO-1c", 1)],
        totals: { "Batches (one per popped seed)": 2, Plants: 2 },
      }),
      clock,
    );
    expect(warnings).toEqual(["GMO #2 has no batch."]);
  });
});

describe("readNumberList", () => {
  it("reads numbers and ranges", () => {
    expect(readNumberList("1-3, 7")).toEqual(["1", "2", "3", "7"]);
    expect(readNumberList("1 to 3, #5 – #6")).toEqual(["1", "2", "3", "5", "6"]);
    expect(readNumberList(12)).toEqual(["12"]);
    expect(readNumberList(null)).toEqual([]);
  });
});

describe("more columns (T231, T273, T275)", () => {
  const S = ["Strain", "Breeder", "Came from", "Pheno numbers", "Keepers", "Nicknames (optional)", "Flowering time (optional)", "Males (optional)", "Females (optional)", "Outside cuts (optional)"];
  const B = [...BATCHES, "Mother since (optional)", "Cut from (optional)"];
  const plan = (strain: CellValue[], rows: BatchInput[], columns = S) => {
    const wb = sheet({ batches: [] });
    wb.sheets.delete("Totals");
    wb.sheets.set("Strains", [columns, strain]);
    wb.sheets.set("Batches", [
      B,
      ...rows.map((extra, i) => {
        const cells = clone(`Row ${i}`, 1, { "Enter with": null, ...extra });
        return [...cells, extra["Mother since (optional)"] ?? null, extra["Cut from (optional)"] ?? null];
      }),
    ]);
    return planImport(wb, clock);
  };
  const GMO: CellValue[] = ["GMO", "Mamiko", "Seed", "2-4, 40", "", "Garlic Cookies, GC", "9 to 10 weeks", "2", "3, 4", "40"];

  it("reads nicknames, flowering time, males, females and outside cuts", () => {
    const { plan: made, problems, warnings } = plan(GMO, [{}]);
    expect(problems).toEqual([]);
    expect(made!.strains[0]).toMatchObject({ nicknames: ["Garlic Cookies", "GC"], flowerDaysMin: 63, flowerDaysMax: 70, flowerDaysFromSeed: false });
    expect(made!.strains[0].phenoRows.map((p) => [p.number, p.sex ?? null, p.isCut ?? false])).toEqual([[1, null, false], [2, "male", false], [3, "female", false], [4, "female", false], [40, null, true]]);
    expect(warnings.some((w) => w.includes("far past"))).toBe(false);
  });

  it("refuses a pheno that isn't there, or is both male and female", () => {
    expect(plan(GMO.with(7, "9"), [{}]).problems).toEqual(["Strains row 2: male #9 isn't one of its phenos or on the Batches tab."]);
    expect(plan(GMO.with(8, "2, 3"), [{}]).problems[0]).toContain("#2 is under both Males and Females");
    expect(plan(GMO.with(9, "1"), [{ "Seed or clone": "Seed", "Rooted is": null }]).problems[0]).toContain("is an outside cut, but row 2");
  });

  it("links a clone to its mother, also one further down, with the day she became one", () => {
    const { plan: made, problems } = plan(GMO, [{ "Cut from (optional)": "row 1" }, { Mother: "Yes", "Mother since (optional)": "20 days ago" }]);
    expect(problems).toEqual([]);
    expect(made!.batches.map((b) => b.motherRow)).toEqual([3, undefined]);
    expect(made!.batches[1].events.at(-1)).toMatchObject({ type: "mother_start", occurredAt: new Date("2026-11-27T12:00:00Z") });
  });

  it("moves a start nobody knows to before she became a mother", () => {
    for (const how of ["Unknown", "Guess"]) {
      const { plan: made, problems } = plan(GMO, [{ Mother: "Yes", "Mother since (optional)": "2026-09-01", "Start is": how, ...(how === "Unknown" && { "Start date (sown/cloned)": null }) }]);
      expect(problems).toEqual([]);
      const events = made!.batches[0].events.toSorted((a, b) => +a.occurredAt - +b.occurredAt);
      expect(events[0].type).toBe("cloned");
      expect(events[0].isEstimated).toBe(true);
    }
  });

  it("refuses a mother that isn't on the sheet, goes round in a circle, or wasn't alive yet", () => {
    expect(plan(GMO, [{ "Cut from (optional)": "Mom" }]).problems[0]).toContain('has the label "Mom"');
    expect(plan(GMO, [{ "Cut from (optional)": "Row 1" }, { "Cut from (optional)": "Row 0" }]).problems[0]).toContain("can't be cut from its own clones");
    expect(plan(GMO, [{ Mother: "Yes", "Mother since (optional)": "2026-09-01" }]).problems[0]).toContain("a mother before it started");
    expect(plan(GMO, [{ "Mother since (optional)": "2026-12-01" }]).problems[0]).toContain("Mother isn't Yes");
  });
});

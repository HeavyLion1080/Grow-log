import { describe, expect, it, test } from "vitest";
import type { RoomOption } from "./batch-form";
import type { Stage } from "./batch-status";
import {
  ageDays,
  ageText,
  arrange,
  changeView,
  filterChoices,
  filterNames,
  findChoices,
  hasFilter,
  keptShown,
  matchesSearch,
  nicknameNote,
  foundBy,
  matchingBatches,
  readView,
  viewQuery,
  withoutFilters,
  type BatchView,
  type Shown,
  type ViewBatch,
  leavesOutOthers,
  matchesPheno,
} from "./batch-view";
import { stageGroups } from "./stage-groups";

const rooms: RoomOption[] = [
  {
    id: "flower",
    name: "Flower room",
    tables: [
      { id: "t1", name: "Table 1", zones: [{ id: "f1a1", label: "A1" }, { id: "f1a2", label: "A2" }] },
      { id: "t2", name: "Table 2", zones: [{ id: "f2a1", label: "A1" }] },
    ],
  },
  { id: "veg", name: "Veg room", tables: [{ id: "v1", name: "Tent", zones: [{ id: "va1", label: "A1" }] }] },
];

const nov = (day: number) => new Date(Date.UTC(2026, 10, day, 12));
const clock = { today: "2026-11-30", timeZone: "America/New_York" };

const batch = (id: string, more: Partial<ViewBatch> = {}): ViewBatch => ({
  id,
  label: id,
  strainId: "blue",
  strainName: "Blue Dream",
  breeder: "HSO",
  nicknames: [],
  phenoId: "blue-1",
  phenoNumber: 1,
  stage: "Flower",
  stageStartedAt: nov(1),
  isMother: false,
  zoneId: "f1a1",
  plantCount: 1,
  age: { type: "cloned", startedAt: nov(1), isEstimated: false },
  ...more,
});
const gelato = { strainId: "gelato", strainName: "Gelato", breeder: "X", nicknames: [], phenoId: "gelato-1" };

const view = (more: Partial<BatchView> = {}): BatchView => ({ sort: "newest", ...more });
const none: Shown = new Map();
const lay = (batches: ViewBatch[], v: BatchView, shown = none) => arrange(batches, v, rooms, shown, clock);
const ids = (batches: ViewBatch[], v: BatchView) =>
  lay(batches, v).groups.flatMap((g) => g.batches.map((b) => b.id));
const layout = (batches: ViewBatch[], v: BatchView) =>
  lay(batches, v).groups.map((g) => [g.name, ...g.batches.map((b) => b.id)]);
const read = (query: string, batches = [batch("a"), batch("g", gelato)]) =>
  readView(new URLSearchParams(query), batches, rooms);

describe("the link", () => {
  it("is empty for the plain list", () => {
    expect(viewQuery(read(""))).toBe("");
  });

  it("reads back what was picked", () => {
    const picked = view({
      search: "blue #1",
      strain: "blue",
      pheno: "blue-1",
      stage: "Flower",
      room: "flower",
      table: "t1",
      zone: "f1a2",
      group: "stage",
      sort: "days",
    });
    expect(read(viewQuery(picked))).toEqual(picked);
  });

  it("leaves out what doesn't exist", () => {
    expect(viewQuery(read("strain=gone&stage=Archived&room=gone&group=toString&sort=x"))).toBe("");
  });

  it("leaves out a pheno, table or zone that isn't in what's picked above it", () => {
    expect(viewQuery(read("strain=gelato&pheno=blue-1"))).toBe("?strain=gelato");
    expect(viewQuery(read("room=veg&table=t1&zone=f1a1"))).toBe("?room=veg");
    expect(viewQuery(read("room=flower&table=t2&zone=f1a1"))).toBe("?room=flower&table=t2");
    expect(viewQuery(read("pheno=blue-1&zone=f1a1"))).toBe("");
  });
});

describe("changeView", () => {
  const all = view({ strain: "blue", pheno: "blue-1", room: "flower", table: "t1", zone: "f1a1", stage: "Veg" });

  it("clears what was picked inside a changed strain, room or table", () => {
    expect(changeView(all, { strain: "gelato" })).toMatchObject({ pheno: undefined, zone: "f1a1" });
    expect(changeView(all, { room: "veg" })).toMatchObject({ table: undefined, zone: undefined, pheno: "blue-1" });
    expect(changeView(all, { table: "t2" })).toMatchObject({ room: "flower", zone: undefined });
  });

  it("keeps the rest, and Show all keeps the groups and sort", () => {
    expect(changeView(all, { sort: "days" })).toEqual({ ...all, sort: "days" });
    const shown = withoutFilters({ ...all, group: "room", sort: "age" });
    expect(shown).toEqual({ group: "room", sort: "age" });
    expect(hasFilter(shown)).toBe(false);
  });
});

describe("filters", () => {
  const batches = [
    batch("a", { plantCount: 3 }),
    batch("b", { zoneId: "f2a1", phenoId: "blue-2", phenoNumber: 2 }),
    batch("c", { zoneId: "va1", stage: "Veg" }),
    batch("d", { ...gelato, zoneId: "f1a2" }),
    batch("e", { zoneId: undefined }),
  ];

  it("combines them", () => {
    expect(ids(batches, view({ strain: "blue" }))).toEqual(["a", "b", "c", "e"]);
    expect(ids(batches, view({ strain: "blue", pheno: "blue-2" }))).toEqual(["b"]);
    expect(ids(batches, view({ room: "flower" }))).toEqual(["a", "b", "d"]);
    expect(ids(batches, view({ room: "flower", table: "t1" }))).toEqual(["a", "d"]);
    expect(ids(batches, view({ room: "flower", table: "t1", zone: "f1a2" }))).toEqual(["d"]);
    expect(ids(batches, view({ strain: "blue", room: "flower", stage: "Veg" }))).toEqual([]);
  });

  it("counts what matches, out of the whole list", () => {
    const list = lay(batches, view({ strain: "blue", room: "flower" }));
    expect([list.matchCount, list.plantCount, list.totalCount]).toEqual([2, 4, 5]);
    expect(list.hidden.map((b) => b.id)).toEqual(["c", "d", "e"]);
  });

  it("offers only what batches have, plus what's picked", () => {
    const choices = filterChoices(batches.slice(0, 1), [], view({ stage: "Drying", room: "veg" }), rooms);
    expect(choices.stages.map((c) => c.label)).toEqual(["Flower", "Drying"]);
    expect(choices.rooms.map((c) => c.label)).toEqual(["Flower room", "Veg room"]);
    expect(choices.tables).toEqual([]);
    expect(choices.strains.map((c) => c.label)).toEqual(["Blue Dream"]);
  });

  it("offers the strains of archived and split batches, and tells apart two with one name", () => {
    const other = { ...batch("z"), strainId: "blue2", breeder: "Other" };
    const choices = filterChoices(batches, [other], view({ strain: "blue" }), rooms);
    expect(choices.strains.map((c) => c.label)).toEqual(["Blue Dream (HSO)", "Blue Dream (Other)", "Gelato"]);
    expect(choices.phenos.map((c) => c.label)).toEqual(["#1", "#2"]);
  });

  it("names what's picked", () => {
    const picked = view({ strain: "blue", pheno: "blue-2", room: "flower", table: "t2" });
    expect(filterNames(picked, filterChoices(batches, [], picked, rooms))).toEqual([
      "Blue Dream", "#2", "Flower room", "Table 2",
    ]);
  });
});

describe("search", () => {
  const b = batch("Jan clones", { strainName: "Fuego'Z R1", breeder: "Clearwater Génétics", phenoNumber: 1 });

  it.each(["fuego", "FUEGOZ", "fuego’z", "r1 fue", "jan", "clearwater genetics", "#1 fuego", "#", "  ", undefined])(
    "finds %j",
    (text) => expect(matchesSearch(b, text)).toBe(true),
  );

  it.each(["gelato", "fuego gelato", "#2", "#10"])("doesn't find %j", (text) =>
    expect(matchesSearch(b, text)).toBe(false),
  );

  it("only finds #1 for #1, not #10", () => {
    expect(matchesSearch({ ...b, phenoNumber: 10 }, "#1")).toBe(false);
  });

  it("finds a number in the strain or label too, and a pheno without the #", () => {
    const glue = { ...b, strainName: "Gorilla Glue #4", label: "Bench #12", phenoNumber: 7 };
    for (const text of ["gorilla glue #4", "bench #12", "glue #7", "glue 7"]) {
      expect(matchesSearch(glue, text), text).toBe(true);
    }
    expect(matchesSearch(glue, "#1")).toBe(false);
    expect(matchesSearch(glue, "glue #3")).toBe(false);
  });

  it("combines with the filters, and Show all clears it", () => {
    const batches = [batch("a"), batch("b", { zoneId: "va1" }), batch("c", gelato)];
    const v = view({ search: "blue", room: "flower" });
    expect(ids(batches, v)).toEqual(["a"]);
    expect(hasFilter(view({ search: "blue" }))).toBe(true);
    expect(hasFilter(withoutFilters(v))).toBe(false);
  });

  it("shortens a dropdown by name or breeder", () => {
    const { strains } = filterChoices([batch("a"), batch("c", gelato)], [], view(), rooms);
    expect(findChoices(strains, "").length).toBe(2);
    expect(findChoices(strains, "gel").map((c) => c.label)).toEqual(["Gelato"]);
    expect(findChoices(strains, "hso dream").map((c) => c.label)).toEqual(["Blue Dream"]);
    expect(findChoices(strains, "zzz")).toEqual([]);
  });
});

describe("matchingBatches", () => {
  const batches = [
    batch("a"),
    batch("veg", { stage: "Veg", zoneId: "va1" }),
    batch("g", gelato),
    batch("dried", { stage: "Dried" }),
    batch("no zone", { zoneId: undefined }),
  ];
  const match = (v: BatchView) => matchingBatches(batches, v, rooms).map((b) => b.id);

  it("has every batch without a filter", () => {
    expect(match(view())).toEqual(["a", "veg", "g", "dried", "no zone"]);
  });

  it("combines the filters, and leaves out a batch with no zone while a room is picked", () => {
    expect(match(view({ strain: "blue", room: "flower" }))).toEqual(["a", "dried"]);
    expect(match(view({ strain: "blue", room: "flower", stage: "Flower" }))).toEqual(["a"]);
    expect(match(view({ search: "nonsense" }))).toEqual([]);
  });

  it("has what the list counts plus the dried ones, and not one that only stays after a save", () => {
    const shown: Shown = new Map(batches.map((b) => [b.id, b]));
    const now = [{ ...batches[0], zoneId: "va1" }, ...batches.slice(1)];
    for (const v of [view(), view({ room: "flower" }), view({ stage: "Dried" }), view({ strain: "gelato" })]) {
      const list = lay(now, v, shown);
      const listed = [...list.groups.flatMap((g) => g.batches), ...list.dried]
        .filter((b) => !list.stale.has(b.id))
        .map((b) => b.id);
      expect(matchingBatches(now, v, rooms).map((b) => b.id).sort()).toEqual(listed.sort());
    }
  });

  it("matches nothing for a strain only archived batches have, as long as those are known", () => {
    const archived = batch("old", { strainId: "og", strainName: "OG" });
    const link = new URLSearchParams("?strain=og");
    expect(match(readView(link, [...batches, archived], rooms))).toEqual([]);
  });
});

describe("groups", () => {
  const batches = [
    batch("no zone", { zoneId: undefined, stage: undefined, stageStartedAt: undefined }),
    batch("veg", { zoneId: "va1", stage: "Veg", ...gelato }),
    batch("table 2", { zoneId: "f2a1", phenoId: "blue-10", phenoNumber: 10 }),
    batch("table 1", { zoneId: "f1a2", phenoId: "blue-2", phenoNumber: 2 }),
  ];

  test.each([
    ["stage", [["Veg", "veg"], ["Flower", "table 2", "table 1"], ["No stage yet", "no zone"]]],
    ["strain", [["Blue Dream", "no zone", "table 2", "table 1"], ["Gelato", "veg"]]],
    ["pheno", [["Blue Dream #1", "no zone"], ["Blue Dream #2", "table 1"], ["Blue Dream #10", "table 2"], ["Gelato #1", "veg"]]],
    ["room", [["Flower room", "table 2", "table 1"], ["Veg room", "veg"], ["No zone yet", "no zone"]]],
    ["table", [["Flower room · Table 1", "table 1"], ["Flower room · Table 2", "table 2"], ["Veg room · Tent", "veg"], ["No zone yet", "no zone"]]],
    ["zone", [["Flower room · Table 1 · A2", "table 1"], ["Flower room · Table 2 · A1", "table 2"], ["Veg room · Tent · A1", "veg"], ["No zone yet", "no zone"]]],
  ] as const)("by %s, in order", (group, expected) => {
    expect(layout(batches, view({ group }))).toEqual(expected);
  });

  it("sorts across the zones of a room, not zone by zone", () => {
    const inRoom = [
      batch("new", { zoneId: "f1a1", stageStartedAt: nov(20) }),
      batch("old", { zoneId: "f2a1", stageStartedAt: nov(2) }),
      batch("mid", { zoneId: "f1a2", stageStartedAt: nov(10) }),
    ];
    expect(layout(inRoom, view({ group: "room", sort: "days" }))).toEqual([
      ["Flower room", "old", "mid", "new"],
    ]);
  });
});

describe("sorting", () => {
  it("has the home page's order and counts when grouped by stage with most days first", () => {
    const stages: (Stage | undefined)[] = ["Drying", "Clone", "Veg", "Flower", "Seedling", undefined, "Dried"];
    const batches = stages.flatMap((stage, i) =>
      [5, 1, undefined, 9, 1].map((day, j) => ({
        ...batch(`${i}-${j}`, {
          stage,
          stageStartedAt: stage && day ? nov(day) : undefined,
          isMother: j === 1,
          plantCount: j + 1,
        }),
        isSplitUndone: false,
      })),
    );
    const list = lay(batches, view({ group: "stage", sort: "days" }));
    const home = stageGroups(batches);
    expect(list.groups.map((g) => [g.name, g.plantCount, g.batches.map((b) => b.id)])).toEqual(
      home.groups.map((g) => [g.name, g.plantCount, g.batches.map((b) => b.id)]),
    );
    expect(list.dried).toHaveLength(home.driedCount);
  });

  it("puts the oldest first, by the days up to a harvest, and unknown starts last", () => {
    const age = { type: "cloned" as const, isEstimated: false };
    const batches = [
      batch("unknown", { age }),
      batch("growing 20", { age: { ...age, startedAt: nov(11) } }),
      batch("cut at 9", { stage: "Drying", age: { ...age, startedAt: nov(1), endedAt: nov(10), endType: "harvested" } }),
      batch("growing 29", { age: { ...age, startedAt: nov(2) } }),
    ];
    expect(ids(batches, view({ sort: "age" }))).toEqual(["growing 29", "growing 20", "cut at 9", "unknown"]);
    // The server has no clock: a steady order, by start.
    const onServer = arrange(batches, view({ sort: "age" }), rooms, none);
    expect(onServer.groups[0].batches.map((b) => b.id)).toEqual(["cut at 9", "growing 29", "growing 20", "unknown"]);
  });

  it("puts the clones that rooted first on top, then unrooted clones, mothers and the rest", () => {
    const clone = { stage: "Clone" as const };
    const batches = [
      batch("veg", { stage: "Veg", stageStartedAt: nov(1) }),
      batch("rooted 5", { ...clone, stageStartedAt: nov(1), rootedAt: nov(5) }),
      batch("mother", { ...clone, stageStartedAt: nov(1), isMother: true, rootedAt: nov(2) }),
      batch("not rooted", { ...clone, stageStartedAt: nov(3) }),
      batch("rooted 3", { ...clone, stageStartedAt: nov(2), rootedAt: nov(3) }),
    ];
    expect(ids(batches, view({ sort: "rooted" }))).toEqual([
      "rooted 3",
      "rooted 5",
      "not rooted",
      "mother",
      "veg",
    ]);
    expect(viewQuery(read("sort=rooted"))).toBe("?sort=rooted");
  });

  it("reads numbers in labels and phenos", () => {
    const batches = [
      batch("Clone 10", { phenoNumber: 2 }),
      batch("clone 2", { phenoNumber: 10 }),
      batch("Clone 1", { ...gelato }),
    ];
    expect(ids(batches, view({ sort: "label" }))).toEqual(["Clone 1", "clone 2", "Clone 10"]);
    expect(ids(batches, view({ sort: "strain" }))).toEqual(["Clone 10", "clone 2", "Clone 1"]);
  });
});

describe("sorting by breeder", () => {
  it("goes by breeder, then strain, pheno and label, ignoring capitals", () => {
    const batches = [
      batch("4", { breeder: "zeta" }),
      batch("3", { breeder: "Alpha", strainId: "s2", strainName: "Zkittlez" }),
      batch("2", { breeder: "alpha", phenoNumber: 10 }),
      batch("1", { breeder: "alpha", phenoNumber: 2 }),
    ];
    expect(ids(batches, view({ sort: "breeder" }))).toEqual(["1", "2", "3", "4"]);
    expect(viewQuery(read("sort=breeder"))).toBe("?sort=breeder");
  });
});

describe("dried batches", () => {
  const batches = [batch("flower"), batch("dried", { stage: "Dried" }), batch("dried g", { stage: "Dried", ...gelato })];

  it("have their own list, which follows the strain and room", () => {
    const list = lay(batches, view());
    expect([list.matchCount, list.totalCount, list.dried.length]).toEqual([1, 1, 2]);
    expect(lay(batches, view({ strain: "blue", room: "flower" })).dried.map((b) => b.id)).toEqual(["dried"]);
  });

  it("are the main list when that stage is picked, and left out for another", () => {
    const list = lay(batches, view({ stage: "Dried" }));
    expect([list.matchCount, list.totalCount, list.dried.length]).toEqual([2, 2, 0]);
    expect(lay(batches, view({ stage: "Flower" })).dried).toEqual([]);
  });
});

describe("coming back to the list (T167)", () => {
  const before = [batch("a"), batch("b")];
  const seen = { query: "?room=flower", shown: new Map(before.map((b) => [b.id, b])) as Shown };
  const now = [before[0], { ...before[1], zoneId: "va1" }];
  const staleIn = (shown: Shown) => [...lay(now, view({ room: "flower" }), shown).stale.keys()];

  it("keeps what a save made stop matching, until the grower comes back", () => {
    expect(staleIn(keptShown(seen, "?room=flower", false))).toEqual(["b"]);
    expect(staleIn(keptShown(seen, "?room=flower", true))).toEqual([]);
  });

  it("puts a batch that was only just dried with the dried ones after coming back", () => {
    const dried = [before[0], { ...before[1], stage: "Dried" as const }];
    expect(lay(dried, view(), keptShown(seen, "?room=flower", true)).dried.map((b) => b.id)).toEqual(["b"]);
  });

  it("starts over with another view too", () => {
    expect(keptShown(seen, "?stage=Veg", false).size).toBe(0);
  });
});

describe("a batch that stops matching after a save", () => {
  const before = [batch("a"), batch("b"), batch("c")];
  const shown: Shown = new Map(before.map((b) => [b.id, b]));

  it("stays in its place, but isn't counted", () => {
    const now = [before[0], { ...before[1], zoneId: "va1" }, before[2]];
    const list = lay(now, view({ room: "flower", group: "room" }), shown);
    expect(list.groups.map((g) => [g.name, g.matchCount, g.batches.map((b) => b.id)])).toEqual([
      ["Flower room", 2, ["a", "b", "c"]],
    ]);
    expect([...list.stale]).toEqual([["b", "filter"]]);
    expect(list.matchCount).toBe(2);
  });

  it("stays when it was just marked dry done, also without a filter", () => {
    const now = [before[0], { ...before[1], stage: "Dried" as const }, before[2]];
    const list = lay(now, view(), shown);
    expect(list.groups[0].batches.map((b) => b.id)).toEqual(["a", "b", "c"]);
    expect(list.dried).toEqual([]);
    expect([...list.stale]).toEqual([["b", "dried"]]);
    expect(lay(now, view()).dried.map((b) => b.id)).toEqual(["b"]);
  });

  it("says it left the filter if it was dried and moved away", () => {
    const now = [{ ...before[0], stage: "Dried" as const, zoneId: "va1" }];
    expect([...lay(now, view({ room: "flower" }), shown).stale]).toEqual([["a", "filter"]]);
  });

  it("stays in the dried list if it was there, and isn't counted", () => {
    const dried = [batch("x", { stage: "Dried" }), batch("y", { stage: "Dried" })];
    const seen: Shown = new Map(dried.map((b) => [b.id, b]));
    const same = lay(dried, view({ room: "flower" }), seen);
    expect([same.dried.length, same.driedCount, same.stale.size]).toEqual([2, 2, 0]);
    const moved = lay([{ ...dried[0], zoneId: "va1" }, dried[1]], view({ room: "flower" }), seen);
    expect(moved.dried.map((b) => b.id)).toEqual(["x", "y"]);
    expect([moved.driedCount, moved.matchCount, [...moved.stale]]).toEqual([1, 0, [["x", "filter"]]]);
  });

  it("puts every batch on the page exactly once", () => {
    const now = [before[0], { ...before[1], stage: "Dried" as const }, { ...before[2], zoneId: "va1" }, batch("d", { stage: "Dried" })];
    for (const v of [view(), view({ room: "veg" }), view({ stage: "Dried" }), view({ strain: "gelato" })]) {
      const list = lay(now, v, shown);
      const all = [...list.groups.flatMap((g) => g.batches), ...list.dried, ...list.hidden];
      expect(all.map((b) => b.id).sort()).toEqual(["a", "b", "c", "d"]);
    }
  });
});

describe("age", () => {
  const age = { type: "cloned" as const, startedAt: nov(1), isEstimated: false };

  it("is today's day while growing, and the days to harvest after", () => {
    expect(ageText(age, clock)).toBe("Day 30 since cloned (week 5)");
    const cut = { ...age, type: "sown" as const, endedAt: nov(21), endType: "harvested" as const };
    expect(ageDays(cut, clock)).toBe(20);
    expect(ageText(cut, clock)).toBe("20 days, sown to harvest");
    expect(ageText({ ...cut, endType: "dry_done" }, clock)).toBe("20 days, sown to dry done");
  });

  it("says so if the start is unknown", () => {
    expect(ageText({ ...age, startedAt: undefined }, clock)).toBe("Unknown when it was cloned");
  });
});

describe("sex and herm (T228)", () => {
  const batches = [
    batch("male", { sex: "male" }),
    batch("elsewhere", { sex: "male", zoneId: "va1" }),
    batch("female", { sex: "female" }),
    batch("hermed", { sex: "female", herm: "own" }),
    batch("unknown", { sex: null, herm: "before split" }),
  ];

  it("shows only the males of one room", () => {
    expect(ids(batches, view({ sex: "male" }))).toEqual(["male", "elsewhere"]);
    expect(ids(batches, view({ sex: "male", room: rooms[0].id }))).toEqual(["male"]);
  });

  it("shows females, ones not sexed yet, and herms, also from before a split", () => {
    expect(ids(batches, view({ sex: "female" }))).toEqual(["female", "hermed"]);
    expect(ids(batches, view({ sex: "unknown" }))).toEqual(["unknown"]);
    expect(ids(batches, view({ sex: "herm" }))).toEqual(["hermed", "unknown"]);
  });

  it("is in the link and counts as a filter, and archived batches follow it", () => {
    for (const sex of ["male", "unknown", "herm"]) expect(viewQuery(read(`sex=${sex}`))).toBe(`?sex=${sex}`);
    expect(matchesPheno({ ...gelato, label: "x", phenoNumber: 1, sex: "male" }, view({ sex: "male" }))).toBe(true);
    expect(matchesPheno({ ...gelato, label: "x", phenoNumber: 1 }, view({ sex: "male" }))).toBe(false);
    expect(read("sex=toString").sex).toBeUndefined();
    expect(hasFilter(view({ sex: "male" }))).toBe(true);
    expect(leavesOutOthers(view({ sex: "male" }))).toBe(false);
  });
});

describe("mothers and keepers (T98)", () => {
  const batches = [
    batch("mother", { stage: "Veg", isMother: true }),
    batch("veg", { stage: "Veg" }),
    batch("keeper", { ...gelato, isKeeper: true }),
  ];

  it("shows the veg room without its mothers, or only them", () => {
    expect(ids(batches, view({ stage: "Veg", mothers: "none" }))).toEqual(["veg"]);
    expect(ids(batches, view({ mothers: "only" }))).toEqual(["mother"]);
  });

  it("shows only the keepers' batches", () => {
    expect(ids(batches, view({ keepers: "1" }))).toEqual(["keeper"]);
    expect(matchesPheno({ ...gelato, label: "x", phenoNumber: 1, isKeeper: true }, view({ keepers: "1" }))).toBe(true);
    expect(matchesPheno({ ...gelato, label: "x", phenoNumber: 1 }, view({ keepers: "1" }))).toBe(false);
  });

  it("shows candidates too, or only the phenos the grower let go of (T72, T73)", () => {
    const more = [...batches, batch("candidate", { ...gelato, phenoStatus: "candidate" }), batch("dropped", { ...gelato, isLetGo: true })];
    expect(ids(more, view({ keepers: "candidates" }))).toEqual(["keeper", "candidate"]);
    expect(ids(more, view({ keepers: "dropped" }))).toEqual(["dropped"]);
    expect(viewQuery(read("mothers=only&keepers=dropped"))).toBe("?mothers=only&keepers=dropped");
  });

  it("keeps both in the link, and counts them as filters", () => {
    expect(viewQuery(read("mothers=none&keepers=1"))).toBe("?mothers=none&keepers=1");
    expect(viewQuery(read("mothers=maybe&keepers=yes"))).toBe("");
    expect(hasFilter(view({ keepers: "1" }))).toBe(true);
    expect(leavesOutOthers(view({ mothers: "only" }))).toBe(true);
    expect(leavesOutOthers(view({ keepers: "1" }))).toBe(false);
  });
});

describe("nicknames (T165)", () => {
  const glue = batch("Jan", { strainName: "Gorilla Glue #4", breeder: "Ethos", nicknames: ["GG4", "Glue #40"], phenoNumber: 3 });

  it("find a batch, together with its pheno number", () => {
    expect(["gg4", "GG4 #3", "gg4 ethos"].map((s) => matchesSearch(glue, s))).toEqual([true, true, true]);
    expect(matchesSearch(glue, "gg4 #2")).toBe(false);
    expect(matchesSearch(batch("x", { nicknames: ["Glue #40"] }), "#4")).toBe(false);
  });

  it("say which strain it is only when nothing else matched", () => {
    expect(nicknameNote(glue, "gg4")).toBe("Also called GG4, Glue #40 · Breeder: Ethos");
    expect(nicknameNote(glue, "gorilla")).toBeUndefined();
    expect(nicknameNote(glue, "runtz")).toBeUndefined();
    expect(nicknameNote(glue, undefined)).toBeUndefined();
  });

  it("find every strain that shares one in a picker, with its breeder", () => {
    const choices = filterChoices([glue, batch("b", { ...gelato, breeder: "Barney's", nicknames: ["GG4"] })], [], view(), []).strains;
    const found = findChoices(choices, "gg4");
    expect(found.map((c) => foundBy(c, "gg4"))).toEqual(["Barney's, GG4", "Ethos, GG4, Glue #40"]);
    expect(foundBy(found[0], "gelato")).toBeUndefined();
    expect(foundBy(found[0], "")).toBeUndefined();
  });
});

describe("one run (T237)", () => {
  const inRun = { runId: "run-1", runName: "Winter" };
  const batches = [batch("in", inRun), batch("other", { runId: "run-2", runName: "Autumn" }), batch("none", { runId: null, runName: null })];
  const read = (query: string) => readView(new URLSearchParams(query), batches, rooms);

  it("shows only that run's batches, also in the forms that follow the filter", () => {
    const view = read("run=run-1");
    expect(matchingBatches(batches, view, rooms).map((b) => b.id)).toEqual(["in"]);
    expect(hasFilter(view)).toBe(true);
    expect(leavesOutOthers(view)).toBe(false);
    expect(viewQuery(view)).toBe("?run=run-1");
    const choices = filterChoices(batches, [], view, rooms);
    expect(choices.runs.map((r) => r.label)).toEqual(["Autumn", "Winter"]);
    expect(filterNames(view, choices)).toEqual(["Winter"]);
  });

  it("ignores a run without batches", () => {
    expect(read("run=run-3").run).toBeUndefined();
    expect(read("run=").run).toBeUndefined();
  });
});

import { describe, expect, test } from "vitest";
import {
  allBatches,
  homeHref,
  readHomeView,
  stageByRoom,
  byStrain,
  roomWords,
  type HomeNode,
} from "./home-tree";

const batch = (id: string, zoneId: string | null, more = {}) => ({
  id,
  stage: "Veg" as const,
  stageStartedAt: new Date(Date.UTC(2026, 10, 1, 12)),
  isMother: false,
  isSplitUndone: false,
  splitInto: undefined,
  plantCount: 2,
  zoneId,
  strainId: "gelato",
  strainName: "Gelato",
  breeder: "Cookies",
  phenoId: "g1",
  phenoNumber: 1,
  isKeeper: false,
  ...more,
});
type B = ReturnType<typeof batch>;

const zones = (...labels: string[]) => labels.map((label) => ({ id: label, label }));
const rooms = [
  {
    id: "veg",
    name: "Veg room",
    tables: [
      { id: "t1", name: "Bench 1", zones: zones("A1", "A2", "A10") },
      { id: "t2", name: "Bench 2", zones: zones("B1") },
    ],
  },
  { id: "flower", name: "Flower room", tables: [{ id: "t3", name: "Table", zones: zones("F1") }] },
];

/** Each level's label, with what's under it. */
const shape = (nodes: HomeNode<B>[]): unknown[] =>
  nodes.map((n) =>
    n.children.length > 0 ? [n.label, ...shape(n.children)] : [n.label, ...n.batches.map((b) => b.id)],
  );

describe("Home's view from its link (T182a)", () => {
  test("starts on By stage, then by room", () => {
    expect(readHomeView({})).toEqual({ by: "stage", then: "room" });
    expect(readHomeView({ then: "strain" })).toEqual({ by: "stage", then: "strain" });
    expect(readHomeView({ by: "nonsense", then: "nonsense" })).toEqual({ by: "stage", then: "room" });
    // Links from before T182b open by location.
    expect(readHomeView({ by: "room" })).toEqual({ by: "room", then: "location" });
    expect(readHomeView({ by: "room", then: "strain" })).toEqual({ by: "room", then: "strain" });
    expect(readHomeView({ by: "room", then: "room" })).toEqual({ by: "room", then: "location" });
  });

  test("links back to each view", () => {
    expect(homeHref({ by: "stage", then: "room" })).toBe("/");
    // The setting to open by room (T225): every link still comes back as itself.
    expect(readHomeView({}, true)).toEqual({ by: "room", then: "location" });
    for (const view of [{ by: "stage", then: "room" }, { by: "stage", then: "strain" }, { by: "room", then: "location" }, { by: "room", then: "strain" }] as const) {
      expect(readHomeView(Object.fromEntries(new URLSearchParams(homeHref(view, true).slice(2))), true)).toEqual(view);
    }
    expect(homeHref({ by: "stage", then: "strain" })).toBe("/?then=strain");
    expect(homeHref({ by: "room", then: "location" })).toBe("/?by=room");
    expect(homeHref({ by: "room", then: "strain" })).toBe("/?by=room&then=strain");
  });
});

describe("a stage by room (T182a)", () => {
  test("rooms and tables in the Rooms page's order, a table's batches by zone, then no zone", () => {
    const tree = stageByRoom(
      "Veg",
      [batch("f1", "F1"), batch("a10", "A10"), batch("b1", "B1"), batch("a2", "A2"), batch("none", null)],
      rooms,
    );
    expect(shape(tree)).toEqual([
      ["Veg room", ["Bench 1", "a2", "a10"], ["Bench 2", "b1"]],
      ["Flower room", ["Table", "f1"]],
      ["No zone yet", "none"],
    ]);
  });

  test("counts every batch and plant under a level, and keys are unique per stage", () => {
    const [veg] = stageByRoom("Veg", [batch("a1", "A1"), batch("b1", "B1", { plantCount: 5 })], rooms);
    expect([veg.batchCount, veg.plantCount]).toEqual([2, 7]);
    expect(allBatches(veg).map((b) => b.id)).toEqual(["a1", "b1"]);
    expect(veg.key).toBe("Veg:veg");
    expect(stageByRoom("Flower", [batch("a1", "A1")], rooms)[0].key).toBe("Flower:veg");
  });
});

describe("a stage by strain (T182a)", () => {
  test("strains by name, phenos by number, a seed pop under its phenos", () => {
    const tree = byStrain("Veg", [
      batch("g3", "A1", { phenoId: "g3", phenoNumber: 3 }),
      batch("z1", "A1", { strainId: "zkittlez", strainName: "Zkittlez", phenoId: "z1" }),
      batch("g1a", "A1"),
      batch("g1b", "A2"),
    ]);
    expect(shape(tree)).toEqual([
      ["Gelato", ["#1", "g1a", "g1b"], ["#3", "g3"]],
      ["Zkittlez", ["#1", "z1"]],
    ]);
  });

  test("names the breeder when two strains share a name", () => {
    const tree = byStrain("Veg", [
      batch("a", "A1"),
      batch("b", "A1", { strainId: "other", breeder: "Seed Junky", phenoId: "o1" }),
    ]);
    expect(tree.map((n) => n.label)).toEqual(["Gelato (Cookies)", "Gelato (Seed Junky)"]);
  });

  test("a pheno carries its Keeper and Mother tags", () => {
    const [strain] = byStrain("Veg", [batch("a", "A1", { isKeeper: true, isMother: true })]);
    expect(strain.children[0]).toMatchObject({ isKeeper: true, hasMother: true });
  });
});

test("a strain with one pheno and one batch is one strain level holding that pheno (T182a)", () => {
  const [strain] = byStrain("Veg", [batch("only", "A1")]);
  expect(strain.kind).toBe("strain");
  expect(strain.children).toHaveLength(1);
  expect(strain.children[0]).toMatchObject({ kind: "pheno", batchCount: 1 });
});

test("in a room by strain (T182b), a pheno's batches go in grow order, then most days", () => {
  const [strain] = byStrain("veg", [
    batch("flower", "A1", { stage: "Flower" }),
    batch("veg-new", "A1", { stageStartedAt: new Date(Date.UTC(2026, 10, 9, 12)) }),
    batch("veg-old", "A2"),
  ]);
  expect(shape([strain])).toEqual([["Gelato", ["#1", "veg-old", "veg-new", "flower"]]]);
  expect(strain.key).toBe("veg:gelato");
});

describe("where a strain is (T202)", () => {
  test("names one room, counts two or more, and leaves out batches with no zone", () => {
    expect(roomWords([batch("a", "F1"), batch("b", "F1"), batch("c", null)], rooms)).toBe(
      "in Flower room",
    );
    expect(roomWords([batch("a", "A1"), batch("b", "B1"), batch("c", "F1")], rooms)).toBe(
      "in 2 rooms",
    );
    expect(roomWords([batch("a", null)], rooms)).toBeUndefined();
  });
});

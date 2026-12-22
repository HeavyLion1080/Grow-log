import { describe, expect, test } from "vitest";
import type { Stage } from "./batch-status";
import { homeLines, stageGroups } from "./stage-groups";

const batch = (id: string, stage: Stage | undefined, day: number, more = {}) => ({
  id,
  stage,
  stageStartedAt: stage && new Date(Date.UTC(2026, 10, day, 12)),
  isMother: false,
  isSplitUndone: false,
  splitInto: undefined as unknown[] | undefined,
  plantCount: 1,
  ...more,
});

/** Each group's name and the ids in it, e.g. ["Flower", "a", "b"]. */
const layout = (batches: ReturnType<typeof batch>[]) =>
  stageGroups(batches).groups.map((g) => [g.name, ...g.batches.map((b) => b.id)]);

describe("stageGroups", () => {
  test("groups in grow order and skips empty stages", () => {
    expect(
      layout([
        batch("drying", "Drying", 1),
        batch("flower", "Flower", 1),
        batch("clone", "Clone", 1),
        batch("seedling", "Seedling", 1),
      ]),
    ).toEqual([
      ["Seedling", "seedling"],
      ["Clone", "clone"],
      ["Flower", "flower"],
      ["Drying", "drying"],
    ]);
  });

  test("puts the highest flower day first", () => {
    expect(
      layout([batch("mid", "Flower", 10), batch("new", "Flower", 20), batch("old", "Flower", 1)]),
    ).toEqual([["Flower", "old", "mid", "new"]]);
  });

  test("keeps the order given for batches that started together", () => {
    expect(
      layout([batch("1", "Seedling", 5), batch("2", "Seedling", 5), batch("3", "Seedling", 5)]),
    ).toEqual([["Seedling", "1", "2", "3"]]);
  });

  test("puts unknown start dates after the ones with a day, and mothers after both", () => {
    const unknown = { stageStartedAt: undefined };
    const mother = { isMother: true };
    expect(
      layout([
        batch("unknown mom", "Clone", 1, { ...unknown, ...mother }),
        batch("unknown 1", "Clone", 1, unknown),
        batch("mom", "Clone", 1, mother),
        batch("new", "Clone", 20),
        batch("unknown 2", "Clone", 1, unknown),
        batch("old", "Clone", 10),
      ]),
    ).toEqual([["Clone", "old", "new", "unknown 1", "unknown 2", "mom", "unknown mom"]]);
  });

  test("puts mothers last in clone and veg", () => {
    const mother = { isMother: true };
    expect(
      layout([
        batch("clone mom", "Clone", 1, mother),
        batch("clone", "Clone", 9),
        batch("veg mom", "Veg", 1, mother),
        batch("veg", "Veg", 9),
      ]),
    ).toEqual([
      ["Clone", "clone", "clone mom"],
      ["Veg", "veg", "veg mom"],
    ]);
  });

  test("sorts a mother by its day in flower and drying", () => {
    const mother = { isMother: true };
    expect(
      layout([
        batch("flower", "Flower", 9),
        batch("flower mom", "Flower", 1, mother),
        batch("drying", "Drying", 9),
        batch("drying mom", "Drying", 1, mother),
      ]),
    ).toEqual([
      ["Flower", "flower mom", "flower"],
      ["Drying", "drying mom", "drying"],
    ]);
  });

  test("leaves out split originals, undone splits, archived and dried batches", () => {
    const { groups, driedCount } = stageGroups([
      batch("original", "Veg", 1, { splitInto: [{}] }),
      batch("undone", "Veg", 1, { isSplitUndone: true }),
      batch("archived", "Archived", 1),
      batch("dried", "Dried", 1),
      batch("dried original", "Dried", 1, { splitInto: [{}] }),
    ]);
    expect(groups).toEqual([]);
    expect(driedCount).toBe(1);
  });

  test("shows a batch with no stage in a last group", () => {
    expect(
      layout([
        batch("none", undefined, 1),
        batch("drying", "Drying", 1),
        batch("none 2", undefined, 1),
      ]),
    ).toEqual([
      ["Drying", "drying"],
      ["No stage yet", "none", "none 2"],
    ]);
  });

  test("adds up the plants, and keeps a batch with none left", () => {
    const { groups } = stageGroups([
      batch("a", "Veg", 1, { plantCount: 5 }),
      batch("b", "Veg", 1, { plantCount: 0 }),
    ]);
    expect(groups[0].plantCount).toBe(5);
    expect(groups[0].batches).toHaveLength(2);
  });
});

describe("homeLines (T48)", () => {
  const b = (id: string, seedPopId: string | null, more = {}) => ({
    id,
    seedPopId,
    isMother: false,
    isKeeper: false,
    ...more,
  });
  const shape = (lines: ReturnType<typeof homeLines<ReturnType<typeof b>>>) =>
    lines.map((l) => (l.kind === "batch" ? l.batch.id : `pop:${l.batches.map((x) => x.id).join(",")}`));

  test("a pop of 30 takes one line, where its first batch was", () => {
    const pop = Array.from({ length: 30 }, (_, i) => b(`p${i}`, "pop"));
    const lines = homeLines([b("before", null), ...pop, b("after", null)]);
    expect(lines).toHaveLength(3);
    expect(shape(lines)[0]).toBe("before");
    expect(lines[1].kind === "pop" && lines[1].batches).toHaveLength(30);
    expect(shape(lines)[2]).toBe("after");
  });

  test("keeps the order, with two pops mixed together", () => {
    const lines = homeLines([b("a1", "a"), b("b1", "b"), b("a2", "a"), b("c", null), b("b2", "b")]);
    expect(shape(lines)).toEqual(["pop:a1,a2", "pop:b1,b2", "c"]);
  });

  test("a lone batch of a pop, mothers and keepers stay on their own lines", () => {
    const lines = homeLines([
      b("lone", "x"),
      b("m", "y", { isMother: true }),
      b("k", "y", { isKeeper: true }),
      b("y1", "y"),
      b("y2", "y"),
    ]);
    expect(shape(lines)).toEqual(["lone", "m", "k", "pop:y1,y2"]);
  });
});

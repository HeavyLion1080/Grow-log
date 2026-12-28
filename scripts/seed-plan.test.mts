import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activeEvents, batchStatus, carriedOver, stageAfter } from "../app/batches/batch-status.ts";
import { ageStart, dayNumber } from "../app/batches/day-counter.ts";
import { dayIn } from "../app/batches/event-time.ts";
import { isStartUnknown, moveSavedWithHarvest } from "../app/batches/existing-steps.ts";
import { zoneLabels } from "../app/rooms/zone-labels.ts";
import { zoneName } from "../app/rooms/zone-names.ts";
import { READY_TAGS } from "../db/note-tags.ts";
import {
  buildSeed,
  notEmptyProblems,
  readOptions,
  READINGS,
  ROOMS,
  RUN,
  SAMPLE_HUNT,
  type SeedBatch,
  type SeedPlan,
  seedProblems,
  SPLIT_LABEL,
  STRAINS,
  UNDONE_SPLIT_LABEL,
} from "./seed-plan.mts";

// Midday, just after midnight and late evening, and days with a US clock change behind them.
const MOMENTS = [
  ["midday in New York", "2026-12-26T17:00:00Z", "America/New_York"],
  ["just after midnight in New York", "2026-12-26T05:00:00.500Z", "America/New_York"],
  ["late evening in Los Angeles", "2026-12-27T07:30:00Z", "America/Los_Angeles"],
  ["the day after clocks go forward", "2027-03-15T16:00:00Z", "America/Chicago"],
  ["the day clocks go back", "2026-11-01T16:00:00Z", "America/Denver"],
  ["early morning in Hawaii", "2026-07-04T11:00:00Z", "Pacific/Honolulu"],
] as const;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function at(moment: string, timeZone: string) {
  vi.setSystemTime(new Date(moment));
  const clock = { today: dayIn(timeZone, new Date()), timeZone };
  return { clock, plan: buildSeed(clock) };
}

const midday = () => at(MOMENTS[0][1], MOMENTS[0][2]);
const all = (plan: SeedPlan) => [...plan.originals, ...plan.parts];

/** The rows as the database gives them back: sorted by time, then by the order they were logged. */
function saved(plan: SeedPlan) {
  return {
    batches: all(plan).map((b) => ({ id: b.id, startingPlantCount: b.plants, splitEventId: b.splitEventId })),
    events: all(plan)
      .flatMap((b) => b.events.map(({ zone, ...e }) => ({ ...e, zoneId: zone, batchId: b.id })))
      .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime()),
    zoneNames: new Map(zoneNames().map((name) => [name, name])),
  };
}

function zoneNames(): string[] {
  return ROOMS.flatMap((r) =>
    r.tables.flatMap((t) => zoneLabels(t.grid).flat().map((label) => zoneName(r.name, t.name, label))),
  );
}

/** A batch's own events that count, in the order the app reads them. */
function activeOf(b: SeedBatch) {
  return activeEvents(b.events).sort((x, y) => x.occurredAt.getTime() - y.occurredAt.getTime());
}

const find = (plan: SeedPlan, label: string) => all(plan).find((b) => b.label === label)!;

describe.each(MOMENTS)("at %s", (_name, moment, timeZone) => {
  it("gives every batch the stage, day, zone and plants it says", () => {
    const { clock, plan } = at(moment, timeZone);
    expect(seedProblems(plan, saved(plan), clock)).toEqual([]);
  });

  it("logs nothing in the future or before the batch's start", () => {
    const { plan } = at(moment, timeZone);
    for (const b of plan.originals) {
      const [first, ...rest] = activeOf(b);
      expect(["sown", "cloned"], b.label).toContain(first.type);
      for (const e of rest) expect(e.occurredAt >= first.occurredAt, b.label).toBe(true);
      for (const e of b.events) expect(e.occurredAt.getTime(), b.label).toBeLessThanOrEqual(Date.now());
    }
  });
});

describe("the check itself", () => {
  it("names a batch that came out wrong", () => {
    const { clock, plan } = midday();
    find(plan, "Veg run").expect = { ...find(plan, "Veg run").expect, day: 99 };
    expect(seedProblems(plan, saved(plan), clock)).toEqual(["Veg run: day is 21, expected 99."]);
  });
});

describe("what the sample covers", () => {
  it("has every stage", () => {
    const stages = new Set(all(midday().plan).map((b) => b.expect.stage));
    expect([...stages].sort()).toEqual(["Archived", "Clone", "Dried", "Drying", "Flower", "Seedling", "Veg"]);
  });

  it("has every kind of batch", () => {
    const kinds = new Set(all(midday().plan).map((b) => b.expect.kind));
    expect([...kinds].sort()).toEqual(["archived", "current", "split", "undone"]);
  });

  it("has a guessed start apart from an unknown one", () => {
    const { plan } = midday();
    const [guessed] = activeOf(find(plan, "Guessed start"));
    expect(guessed.isEstimated).toBe(true);
    expect(isStartUnknown(guessed)).toBe(false);
    expect(isStartUnknown(activeOf(find(plan, "Unknown start"))[0])).toBe(true);
  });

  it("has an autoflower in flower with its age", () => {
    const { clock, plan } = midday();
    const sown = ageStart(activeOf(find(plan, "Auto 1")))!;
    expect(dayNumber(sown.occurredAt, clock)).toBe(55);
  });

  it("has a strain that was never grown and an empty room", () => {
    const { plan } = midday();
    expect(STRAINS.some((s) => !all(plan).some((b) => b.strain === s.name))).toBe(true);
    const used = all(plan).flatMap((b) => b.events.map((e) => e.zone ?? ""));
    expect(ROOMS.some((r) => !used.some((z) => z.startsWith(`${r.name} · `)))).toBe(true);
  });
});

describe("the app's own rules", () => {
  it("uses zones, strains and phenos that exist, and labels once per pheno", () => {
    const { plan } = midday();
    const names = new Set(zoneNames());
    const labels = all(plan).map((b) => `${b.strain} #${b.pheno} ${b.label.toLowerCase()}`);
    expect(new Set(labels).size).toBe(labels.length);
    for (const b of all(plan)) {
      const strain = STRAINS.find((s) => s.name === b.strain);
      expect(strain?.phenos.some((p) => p.number === b.pheno), b.label).toBe(true);
      for (const e of b.events) {
        expect(e.type === "moved", b.label).toBe(e.zone !== null);
        if (e.zone) expect(names, b.label).toContain(e.zone);
      }
    }
    for (const r of READINGS) {
      expect(ROOMS.map((room) => room.name)).toContain(r.room);
      expect(r.ago).toBeGreaterThan(0);
    }
  });

  it("flips photoperiods and starts autoflowers flowering", () => {
    for (const b of all(midday().plan)) {
      const isAuto = STRAINS.find((s) => s.name === b.strain)!.isAutoflower;
      expect(b.events.some((e) => e.type === (isAuto ? "flipped" : "flowering")), b.label).toBe(false);
    }
  });

  it("keeps stages in order, losses within the plants left, and only notes after an archive", () => {
    const { plan } = midday();
    const order = ["Seedling", "Clone", "Veg", "Flower", "Drying", "Dried", "Archived"];
    for (const b of plan.originals) {
      const events = activeOf(b);
      const stages = events.flatMap((e) => stageAfter(e.type) ?? []).map((s) => order.indexOf(s));
      expect(stages, b.label).toEqual([...stages].sort((x, y) => x - y));
      const lost = events.reduce((sum, e) => sum + (e.lossCount ?? 0), 0);
      expect(lost, b.label).toBeLessThanOrEqual(b.plants);
      const archived = events.findIndex((e) => e.type === "archived");
      if (archived !== -1) {
        expect(events.slice(archived + 1).every((e) => e.type === "note"), b.label).toBe(true);
      }
    }
  });

  it("harvests only from flower, and weighs only from the harvest on", () => {
    let pairs = 0;
    for (const b of all(midday().plan)) {
      const events = activeOf(b);
      events.forEach((e, i) => {
        if (e.type === "harvested") {
          expect(batchStatus(b.plants, events.slice(0, i).map((x) => ({ ...x, zoneId: x.zone }))).stage, b.label).toBe("Flower");
          if (moveSavedWithHarvest(events, e)) pairs++;
        }
        if (e.weightGrams !== null) expect(["harvested", "dry_done", "sample_weight", "trimmed", "cured", "jar"], b.label).toContain(e.type);
        expect(e.weighedAs !== null, b.label).toBe(e.type === "harvested" && e.weightGrams !== null);
        expect(e.type === "loss", b.label).toBe(e.lossCount !== null);
      });
    }
    expect(pairs).toBeGreaterThan(0);
  });

  it("splits like the app does", () => {
    const { plan } = midday();
    for (const label of [SPLIT_LABEL, UNDONE_SPLIT_LABEL]) {
      const original = find(plan, label);
      const split = original.events.find((e) => e.type === "split")!;
      const parts = plan.parts.filter((p) => p.splitEventId === split.id);
      const before = original.events.slice(0, original.events.indexOf(split)).map((e) => ({ ...e, zoneId: e.zone }));
      expect(parts.length).toBeGreaterThanOrEqual(2);
      expect(parts.reduce((sum, p) => sum + p.plants, 0)).toBe(batchStatus(original.plants, activeEvents(before)).plantCount);
      expect(before.every((e) => e.occurredAt <= split.occurredAt)).toBe(true);
      expect(carriedOver(before).some((e) => e.type === "harvested")).toBe(false);
      for (const p of parts) {
        expect(p.events[0]).toMatchObject({ type: "moved", occurredAt: split.occurredAt });
      }
      // Nothing but the undo comes after a split, and its parts only have their first move.
      const after = original.events.slice(original.events.indexOf(split) + 1);
      if (label === UNDONE_SPLIT_LABEL) {
        expect(after).toMatchObject([{ type: "voided", voidsEventId: split.id, notes: null }]);
        expect(parts.every((p) => p.events.length === 1)).toBe(true);
      } else {
        expect(after).toEqual([]);
      }
    }
  });

  it("links a fixed event to the one it replaces, which was voided first", () => {
    let fixes = 0;
    for (const b of all(midday().plan)) {
      b.events.forEach((e, i) => {
        if (!e.replacesEventId) return;
        fixes++;
        const before = b.events.slice(0, i);
        const old = before.find((x) => x.id === e.replacesEventId);
        expect(old?.type, b.label).toBe(e.type);
        expect(before.some((x) => x.type === "voided" && x.voidsEventId === old!.id), b.label).toBe(true);
      });
    }
    expect(fixes).toBeGreaterThan(0);
  });

  it("only puts batches it has in the sample run", () => {
    const current = all(midday().plan).filter((b) => b.expect.kind === "current").map((b) => b.label);
    expect(current).toEqual(expect.arrayContaining(RUN.batches));
    expect(current).toEqual(expect.arrayContaining(SAMPLE_HUNT.batches));
    expect(SAMPLE_HUNT.batches).toEqual(expect.arrayContaining(SAMPLE_HUNT.controls));
  });

  it("pops one plant and one pheno per seed", () => {
    const pops = Map.groupBy(all(midday().plan).filter((b) => b.seedPopId), (b) => b.seedPopId);
    expect([...pops.values()].map((p) => p.length).sort()).toEqual([4, 6]);
    for (const pop of pops.values()) {
      expect(new Set(pop.map((b) => b.pheno)).size).toBe(pop.length);
      expect(pop.every((b) => b.plants === 1 && b.splitEventId === null)).toBe(true);
    }
  });
});

describe("notEmptyProblems", () => {
  const empty: [string, number][] = [
    ["public.users", 1], ["public.events", 0], ["public.readings", 0], ["drizzle.__drizzle_migrations", 30],
  ];
  it("takes a database that was just reset", () => {
    expect(notEmptyProblems(new Map(empty))).toEqual([]);
  });
  it("refuses one with anything in it, or without its tables", () => {
    expect(notEmptyProblems(new Map([...empty, ["public.rooms", 2]]))).toHaveLength(1);
    expect(notEmptyProblems(new Map([["public.users", 1]]))).toHaveLength(1);
  });
  it("takes the ready-made tags, but not one the grower added", () => {
    const withTags = (n: number) => notEmptyProblems(new Map([...empty, ["public.note_tags", n]]));
    expect(withTags(READY_TAGS.length)).toEqual([]);
    expect(withTags(READY_TAGS.length + 1)).toHaveLength(1);
  });
});

describe("readOptions", () => {
  it("reads the one option", () => {
    expect(readOptions([], {})).toEqual({ failBeforeCommit: false });
    expect(readOptions(["--fail-before-commit"], {})).toEqual({ failBeforeCommit: true });
  });
  it("refuses an unknown option, and one npm kept because -- was left out", () => {
    expect(readOptions(["--fail"], {}).error).toContain("Unknown option");
    expect(readOptions([], { npm_config_fail_before_commit: "true" }).error).toContain("Put -- before");
  });
});

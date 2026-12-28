import type { EventType } from "../../db/event-types";
import { batchStatus, isHarvest, type StatusEvent } from "./batch-status";
import { extractYields, MADE } from "./extracts";
import { finishedWeights } from "./dry";
import { batchWeights, formatGrams } from "./weights";

// How much a batch gave for the space it took (T128). A batch's space is its share, by plants, of the table
// it stood on when it was cut. Worked out, never stored.

/** A table is often cut over several days, so what was cut this long before still shared it. */
const SAME_RUN_MS = 14 * 86_400_000;

type Event = StatusEvent & { type: EventType; occurredAt: Date };
type Standing = { id: string; startingPlantCount: number; history: Event[] };

/**
 * The square feet each harvested batch took. `batches` are the ones that count: no split originals and none
 * from an undone split. `tables` gives a zone's table and its size, if it has one.
 */
export function batchSpaces(batches: Standing[], tables: ReadonlyMap<string, { tableId: string; sqFt?: number }>): Map<string, number> {
  const all = batches.map((b) => {
    const cut = b.history.findIndex((e) => isHarvest(e.type));
    return { ...b, cut, cutAt: cut < 0 ? Infinity : b.history[cut].occurredAt.getTime() };
  });
  const spaces = new Map<string, number>();
  for (const b of all) {
    if (b.cut < 0) continue;
    const own = batchStatus(b.startingPlantCount, b.history.slice(0, b.cut));
    const table = own.zoneId ? tables.get(own.zoneId) : undefined;
    if (!table?.sqFt || own.plantCount === 0) continue;
    let plants = 0;
    for (const other of all) {
      if (other.cutAt < b.cutAt - SAME_RUN_MS) continue;
      // Where it stood when this one was cut, or when it was cut itself if that was before.
      const until = Math.min(b.cutAt, other.cutAt);
      const before = other.id === b.id || other.cutAt <= b.cutAt
        ? other.history.slice(0, other.cut)
        : other.history.filter((e) => e.occurredAt.getTime() <= until);
      const then = batchStatus(other.startingPlantCount, before);
      // Archived ones without a harvest are gone, and don't take space.
      if (then.stage === "Archived" || !then.zoneId || tables.get(then.zoneId)?.tableId !== table.tableId) continue;
      plants += then.plantCount;
    }
    spaces.set(b.id, (table.sqFt * own.plantCount) / plants);
  }
  return spaces;
}

type Grown = {
  space?: number;
  startingPlantCount: number;
  history: (Parameters<typeof finishedWeights>[0][number] & { outGrams?: number | null })[];
};

/**
 * Grams per square foot of flower, hash and rosin, each over the batches that have it. Trimmed flower and
 * flower with its stems still in never go together, and a batch that was part frozen has no flower number.
 */
export function perSquareFoot(batches: Grown[]) {
  const sums = new Map<string, { name: string; grams: number; space: number }>();
  const add = (key: string, name: string, grams: number, space: number) => {
    const sum = sums.get(key) ?? { name, grams: 0, space: 0 };
    sums.set(key, { name, grams: sum.grams + grams, space: sum.space + space });
  };
  for (const { space, startingPlantCount, history } of batches) {
    if (!space) continue;
    const { dry, frozen } = batchWeights(history, startingPlantCount);
    const { trimmed } = finishedWeights(history, startingPlantCount);
    if (!frozen && trimmed?.isComplete) add("trimmed", "Trimmed flower", trimmed.grams, space);
    else if (!frozen && dry && dry.weighed === dry.events) add("dry", "Flower, untrimmed", dry.grams, space);
    const made = extractYields(history);
    for (const type of ["washed", "pressed"] as const) {
      const grams = made.filter((m) => m.type === type).reduce((n, m) => n + m.made, 0);
      if (grams > 0) add(type, MADE[type] === "hash" ? "Hash" : "Rosin", grams, space);
    }
  }
  return ["trimmed", "dry", "washed", "pressed"].flatMap((key) => {
    const sum = sums.get(key);
    return sum ? [{ key, name: sum.name, text: `${formatGrams(Math.round((sum.grams / sum.space) * 10) / 10)} a square foot` }] : [];
  });
}

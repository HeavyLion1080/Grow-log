import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { batches, events, phenos, strains } from "@/db/schema";
import { loadRooms } from "../rooms/room-data";
import { zoneName } from "../rooms/zone-names";
import type { RoomOption, StrainOption } from "./batch-form";
import {
  activeEvents,
  batchStatus,
  carriedOver,
  dateFixBlocker,
  isStart,
  voidBlocker,
  weightFixBlocker,
  zoneFixBlocker,
} from "./batch-status";
import { ageStart, currentStageStart, isStageStartEstimated, stageStartedAt } from "./day-counter";
import { wetWeight } from "./harvest-weight";
import type { PopStart } from "./seed-pop";

// Server-side only. Every page that shows batches loads them here, so their numbers always match.

/**
 * Rooms with their tables and zones, in the order they were added, for the forms to pick from.
 * Skips tables with no zones and rooms with no tables.
 */
export async function getRoomOptions(): Promise<RoomOption[]> {
  return (await loadRooms())
    .map(({ id, name, tables }) => ({ id, name, tables: tables.filter((t) => t.zones.length > 0) }))
    .filter((r) => r.tables.length > 0);
}

/** Every strain and pheno, and `options` for the forms to pick from: strains with a pheno. */
export async function loadStrains() {
  const [allStrains, allPhenos] = await Promise.all([
    db.select().from(strains).orderBy(asc(strains.name), asc(strains.breeder)),
    db.select().from(phenos).orderBy(asc(phenos.number)),
  ]);
  // Only pass what the forms show.
  const options: StrainOption[] = allStrains
    .map(({ id, name, breeder, isAutoflower }) => ({
      id,
      name,
      breeder,
      isAutoflower,
      phenos: allPhenos
        .filter((p) => p.strainId === id)
        .map((p) => ({ id: p.id, number: p.number, isKeeper: p.isKeeper })),
    }))
    .filter((s) => s.phenos.length > 0);
  return { allStrains, allPhenos, options };
}

/**
 * Every batch, newest first, with what its events say about it. Includes batches made by a split
 * that was undone (`isSplitUndone`), which don't count and have no history.
 */
export async function loadBatches() {
  const [rows, allEvents, roomOptions] = await Promise.all([
    db
      .select({
        id: batches.id,
        label: batches.label,
        startingPlantCount: batches.startingPlantCount,
        isMother: batches.isMother,
        phenoId: batches.phenoId,
        splitEventId: batches.splitEventId,
        seedPopId: batches.seedPopId,
        phenoNumber: phenos.number,
        strainId: phenos.strainId,
        strainName: strains.name,
        isAutoflower: strains.isAutoflower,
      })
      .from(batches)
      .innerJoin(phenos, eq(batches.phenoId, phenos.id))
      .innerJoin(strains, eq(phenos.strainId, strains.id))
      // Batches from one seed pop or split share a createdAt, so list those by pheno number, then label.
      .orderBy(desc(batches.createdAt), asc(phenos.number), asc(batches.label)),
    db
      .select({
        id: events.id,
        batchId: events.batchId,
        type: events.type,
        zoneId: events.zoneId,
        lossCount: events.lossCount,
        weightGrams: events.weightGrams,
        weighedAs: events.weighedAs,
        voidsEventId: events.voidsEventId,
        replacesEventId: events.replacesEventId,
        occurredAt: events.occurredAt,
        isEstimated: events.isEstimated,
        notes: events.notes,
      })
      .from(events)
      .orderBy(asc(events.occurredAt), asc(events.createdAt)),
    getRoomOptions(),
  ]);

  type Row = (typeof rows)[number];
  const rowsById = new Map(rows.map((b) => [b.id, b]));
  const zoneNames = new Map(
    roomOptions.flatMap((r) =>
      r.tables.flatMap((t) =>
        t.zones.map((z) => [z.id, zoneName(r.name, t.name, z.label)] as const),
      ),
    ),
  );

  // Everything logged on each batch, and only what still counts.
  const loggedByBatch = groupByBatch(allEvents);
  const activeByBatch = groupByBatch(activeEvents(allEvents));
  // The batch each split was logged on, also if it was undone.
  const splitBatchIds = new Map(
    allEvents.filter((e) => e.type === "split").map((e) => [e.id, e.batchId]),
  );
  const voidedIds = new Set(allEvents.map((e) => e.voidsEventId));

  const isSplitUndone = (b: Row) => b.splitEventId !== null && voidedIds.has(b.splitEventId);
  const originalOf = (b: Row) =>
    rowsById.get((b.splitEventId && splitBatchIds.get(b.splitEventId)) ?? "");
  /** A batch's own events, after the history it carries on from the batch it was split from. */
  const historyOf = (b: Row): typeof allEvents => {
    const own = activeByBatch.get(b.id) ?? [];
    const original = isSplitUndone(b) ? undefined : originalOf(b);
    return original ? [...carriedOver(historyOf(original)), ...own] : own;
  };

  /** The batch's wet weight, or the one from the batch it was split from after the harvest. */
  const wetWeightOf = (
    b: Row,
  ): (NonNullable<ReturnType<typeof wetWeight>> & { weighedOn: Row }) | undefined => {
    const own = activeByBatch.get(b.id) ?? [];
    if (own.some((e) => e.type === "harvested")) {
      const weight = wetWeight(b.startingPlantCount, own);
      return weight && { ...weight, weighedOn: b };
    }
    const original = isSplitUndone(b) ? undefined : originalOf(b);
    return original && wetWeightOf(original);
  };

  // One list per seed pop, shared by its batches, so the page doesn't send a copy for each.
  const popStarts = new Map<string, PopStart[]>();
  for (const b of rows) {
    const start = (activeByBatch.get(b.id) ?? []).find((e) => isStart(e.type));
    if (!b.seedPopId || !start) continue;
    const { occurredAt, isEstimated } = start;
    const pop = popStarts.get(b.seedPopId) ?? [];
    const { id: batchId, strainId, phenoNumber } = b;
    pop.push({ batchId, strainId, phenoNumber, occurredAt, isEstimated });
    popStarts.set(b.seedPopId, pop);
  }

  const counted = rows.filter((b) => !isSplitUndone(b));
  const all = rows.map((b) => {
    const own = activeByBatch.get(b.id) ?? [];
    const history = historyOf(b);
    const split = own.find((e) => e.type === "split");
    const original = originalOf(b);
    const weight = wetWeightOf(b);
    return {
      ...b,
      ...batchStatus(b.startingPlantCount, history),
      isSplitUndone: isSplitUndone(b),
      /** Every event that still counts, with the history from before a split. Oldest first. */
      history,
      /** Every event logged on this batch, also voided ones and voids. Oldest first. */
      logged: loggedByBatch.get(b.id) ?? [],
      stageStartedAt: stageStartedAt(history),
      stageStart: currentStageStart(history),
      isStageStartEstimated: isStageStartEstimated(history),
      sown: b.isAutoflower ? ageStart(history) : undefined,
      /** When each batch of its seed pop was sown, if it came from one. */
      pop: b.seedPopId ? popStarts.get(b.seedPopId) : undefined,
      wetWeight: weight && {
        weightGrams: weight.weightGrams,
        weighedAs: weight.weighedAs,
        plantCount: weight.plantCount,
        /** Set if it was weighed before the split, so it's for all the plants of that batch. */
        weighedOn:
          weight.weighedOn === b
            ? undefined
            : { id: weight.weighedOn.id, label: weight.weighedOn.label },
      },
      /** Its last harvest, only if it was logged on this batch itself. */
      ownHarvest: own.findLast((e) => e.type === "harvested"),
      isClone: history.some((e) => e.type === "cloned"),
      splitFrom: original && { id: original.id, label: original.label },
      splitInto: split && counted.filter((other) => other.splitEventId === split.id),
      // Includes batches from undone splits, since their labels stay taken.
      takenLabels: rows.filter((other) => other.phenoId === b.phenoId).map((other) => other.label),
      // Newest first, since the latest event is the likeliest mistake.
      voidChoices: own
        .map((e) => ({
          id: e.id,
          type: e.type,
          occurredAt: e.occurredAt,
          isEstimated: e.isEstimated,
          zoneId: e.type === "moved" ? e.zoneId : null,
          zoneName: e.type === "moved" && e.zoneId ? zoneNames.get(e.zoneId) : undefined,
          lossCount: e.lossCount,
          weightGrams: e.weightGrams,
          weighedAs: e.weighedAs,
          notes: e.notes,
          voidBlocker: voidBlocker(e.type, own),
          dateFixBlocker: dateFixBlocker(e.type, own),
          zoneFixBlocker: zoneFixBlocker(e.type, own),
          weightFixBlocker: weightFixBlocker(e.type),
        }))
        .reverse(),
    };
  });

  return { batches: all, roomOptions, zoneNames };
}

/** Each batch's events, in the order given. */
function groupByBatch<T extends { batchId: string }>(events: T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const event of events) {
    const group = groups.get(event.batchId);
    if (group) group.push(event);
    else groups.set(event.batchId, [event]);
  }
  return groups;
}

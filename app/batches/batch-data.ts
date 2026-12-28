import { batchSpaces } from "./yield-space";
import { type BreedingText, loadBreedingTexts } from "../breeding/breeding-texts";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { batches, eventPlants, events, eventTags, phenos, plants, recipes, runs, strains, waterings } from "@/db/schema";
import { loadRooms } from "../rooms/room-data";
import { earlierWatering, type WateringInfo } from "./watering";
import { zoneName } from "../rooms/zone-names";
import type { RoomOption, StrainOption } from "./batch-form";
import {
  archivedFixBlocker,
  activeEvents,
  batchStatus,
  canBeSplit,
  carriedOver,
  dateFixBlocker,
  followedError,
  isStart,
  voidBlocker,
  zoneFixBlocker,
} from "./batch-status";
import { ageStart, currentStageStart, isStageStartEstimated, stageStartedAt } from "./day-counter";
import { leftBehindError } from "./dry";
import { popSprouts } from "./growth";
import { eventTitle, followable, type OpenItem, openItems, rootId } from "./follow-ups";
import { moveSavedWithHarvest, splitNotes } from "./existing-steps";
import { timeOf } from "../strains/flower-time";
import { isSharedStep, takesSharedNotes, type MoveOption, type NoteOption, type StageEventOption, withSharedLines } from "./same-day";
import { isMarkedCut } from "./pop-numbers";
import type { Herm } from "./sex-tags";
import type { PopStart } from "./seed-pop";
import { isPopsPheno } from "./pop-own";
import { loadSownPhenos } from "./sown-phenos";
import { wasZoneFixed } from "./timeline";
import { pickable } from "./zone-search";
import { loadDecisions } from "../phenos/decision-data";
import { loadTagged } from "../plants/tagged-data";
import { isLetGo, phenoStatus } from "../phenos/pheno-status";

// Server-side only. Every page that shows batches loads them here, so their numbers always match.

/** Rooms with their tables and zones, in the order they were added, for the forms to pick from. */
export async function getRoomOptions(): Promise<RoomOption[]> {
  return pickable(await allRoomOptions());
}

/** Hidden ones too (T65, T68), so what's in the history keeps its name. Skips tables with no zones and rooms with no tables. */
async function allRoomOptions(): Promise<RoomOption[]> {
  return (await loadRooms())
    .map((room) => ({
      id: room.id,
      name: room.name,
      type: room.type,
      tables: room.tables
        .filter((t) => t.zones.length > 0)
        .map((t) => ({
          id: t.id,
          name: t.name,
          ...(t.lengthFt && t.widthFt && { sqFt: t.lengthFt * t.widthFt }),
          zones: t.zones.map((z) => ({
            id: z.id,
            label: z.label,
            // Only what differs, since every form gets these.
            ...(z.spot !== z.label && { spot: z.spot }),
            ...((z.isHidden || t.isHidden || room.isHidden) && { isHidden: true as const }),
          })),
        })),
    }))
    .filter((r) => r.tables.length > 0);
}

/** Every strain and pheno, and `options` for the forms to pick from: strains with a pheno. */
export async function loadStrains() {
  const [allStrains, allPhenos, sownPhenos, decided] = await Promise.all([
    db.select().from(strains).orderBy(asc(strains.name), asc(strains.breeder)),
    db.select().from(phenos).orderBy(asc(phenos.number)),
    loadSownPhenos(),
    loadDecisions(),
  ]);
  // Only pass what the forms show.
  const options: StrainOption[] = allStrains
    .map(({ id, name, breeder, nicknames, isAutoflower }) => ({
      id,
      name,
      breeder,
      nicknames,
      isAutoflower,
      phenos: allPhenos
        .filter((p) => p.strainId === id)
        .map((p) => ({
          id: p.id,
          number: p.number,
          status: phenoStatus(p.isKeeper, decided.get(p.id)?.latest),
          sex: p.sex,
          isOutsideCut: isMarkedCut(p, sownPhenos.has(p.id)),
        })),
    }))
    .filter((s) => s.phenos.length > 0);
  return { allStrains, allPhenos, sownPhenos, decided, options };
}

/**
 * Every batch, newest first, with what its events say about it. Includes batches made by a split
 * that was undone (`isSplitUndone`), which don't count and have no history.
 */
export async function loadBatches() {
  const read = () => Promise.all([
    db
      .select({
        id: batches.id,
        label: batches.label,
        startingPlantCount: batches.startingPlantCount,
        isMother: batches.isMother,
        motherBatchId: batches.motherBatchId,
        phenoId: batches.phenoId,
        splitEventId: batches.splitEventId,
        seedPopId: batches.seedPopId,
        /** Its pheno was made by the pop, not one the batch was changed to since. */
        isPopsPheno,
        runId: batches.runId,
        joinedRunAt: batches.joinedRunAt,
        runName: runs.name,
        phenoNumber: phenos.number,
        isKeeper: phenos.isKeeper,
        sex: phenos.sex,
        strainId: phenos.strainId,
        strainName: strains.name,
        breeder: strains.breeder,
        nicknames: strains.nicknames,
        isAutoflower: strains.isAutoflower,
        phenoTime: { flowerDaysMin: phenos.flowerDaysMin, flowerDaysMax: phenos.flowerDaysMax, flowerDaysFromSeed: phenos.flowerDaysFromSeed },
        strainTime: { flowerDaysMin: strains.flowerDaysMin, flowerDaysMax: strains.flowerDaysMax, flowerDaysFromSeed: strains.flowerDaysFromSeed },
      })
      .from(batches)
      .innerJoin(phenos, eq(batches.phenoId, phenos.id))
      .innerJoin(strains, eq(phenos.strainId, strains.id))
      .leftJoin(runs, eq(batches.runId, runs.id))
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
        trimGrams: events.trimGrams,
        larfGrams: events.larfGrams,
        outGrams: events.outGrams,
        meterReading: events.meterReading,
        heightCm: events.heightCm,
        scheduleTaskId: events.scheduleTaskId,
        taskName: events.taskName,
        taskSkipped: events.taskSkipped,
        aspect: events.aspect,
        detail: events.detail,
        score: events.score,
        cloudyPercent: events.cloudyPercent,
        plantPart: events.plantPart,
        followsEventId: events.followsEventId,
        review: events.review,
        reviewer: events.reviewer,
        wateringId: events.wateringId,
        voidsEventId: events.voidsEventId,
        replacesEventId: events.replacesEventId,
        occurredAt: events.occurredAt,
        createdAt: events.createdAt,
        isEstimated: events.isEstimated,
        notes: events.notes,
      })
      .from(events)
      .orderBy(asc(events.occurredAt), asc(events.createdAt)),
    allRoomOptions(),
    // Which tags each note has (T61).
    db.select().from(eventTags).orderBy(asc(eventTags.tagId)),
    loadDecisions(),
    // What each watering by hand was (T117), with its recipe's name back then.
    db.select({ watering: waterings, recipe: recipes.name }).from(waterings).leftJoin(recipes, eq(recipes.id, waterings.recipeId)),
    loadTagged(),
    db.select({ eventId: eventPlants.eventId, code: plants.code }).from(eventPlants).innerJoin(plants, eq(plants.id, eventPlants.plantId)),
    loadBreedingTexts(),
  ]);
  let loaded = await read();
  // The queries aren't one snapshot: a split saved in between can have batches before its event.
  const isSplitMissing = ([found, saved]: typeof loaded) => {
    const ids = new Set(saved.map((e) => e.id));
    return found.some((b) => b.splitEventId && !ids.has(b.splitEventId));
  };
  if (isSplitMissing(loaded)) loaded = await read();
  const [savedRows, savedEvents, roomOptions, savedTags, decided, savedWaterings, taggedByBatch, onPlants, breeding] = loaded;
  const tagsByEvent = Map.groupBy(savedTags, (t) => t.eventId);
  const wateringsById = new Map(savedWaterings.map((w) => [w.watering.id, w]));
  // On how many batches each still counts.
  const watered = Map.groupBy(activeEvents(savedEvents).filter((e) => e.wateringId), (e) => e.wateringId);
  // One that counts on none, e.g. changed on all of them since, says how many it was for.
  const everWatered = Map.groupBy(savedEvents.filter((e) => e.wateringId && !watered.has(e.wateringId)), (e) => e.wateringId);
  const wateringOf = (id: string | null): WateringInfo | undefined => {
    const saved = wateringsById.get(id ?? "");
    if (!saved) return undefined;
    const { amount, unit, measuredAs, ec, ph, runoffEc, runoffPh, runoffPercent } = saved.watering;
    return { id: saved.watering.id, recipeId: saved.watering.recipeId, amount, unit, measuredAs, ec, ph, runoffEc, runoffPh, runoffPercent, recipe: saved.recipe ?? undefined, batches: watered.get(id)?.length ?? new Set(everWatered.get(id)?.map((e) => e.batchId)).size };
  };
  // By the first version, so it's still known once the event was fixed.
  const saved = new Map(savedEvents.map((e) => [e.id, e.replacesEventId]));
  const plantCodes = new Map(onPlants.map((p) => [rootId(p.eventId, saved), p.code]));
  const allEvents = savedEvents.map((e) => ({
    ...e,
    /** The plant it was logged on, e.g. 42 (T332). */
    plantCode: plantCodes.size > 0 ? plantCodes.get(rootId(e.id, saved)) : undefined,
    watering: wateringOf(e.wateringId),
    /** Pollinations and pollen only (T118, T119). */
    breeding: breeding.size > 0 ? breeding.get(rootId(e.id, saved)) : undefined,
    tagIds: tagsByEvent.get(e.id)?.map((t) => t.tagId),
  }));

  const zoneNames = new Map(
    roomOptions.flatMap((r) =>
      r.tables.flatMap((t) =>
        t.zones.map((z) => [z.id, zoneName(r.name, t.name, z.label)] as const),
      ),
    ),
  );

  // Everything logged on each batch, and only what still counts.
  const loggedByBatch = groupByBatch(allEvents);
  const active = activeEvents(allEvents);
  const activeByBatch = groupByBatch(active);
  const eventsById = new Map(allEvents.map((e) => [e.id, e]));
  // A training or problem and its follow-up are compared by their first version (rootId).
  const replaces = new Map(allEvents.map((e) => [e.id, e.replacesEventId]));
  const latestOf = new Map(active.map((e) => [rootId(e.id, replaces), e]));
  const targetOf = (e: { followsEventId: string | null }) =>
    e.followsEventId ? latestOf.get(rootId(e.followsEventId, replaces)) : undefined;
  // The newest version of the split a batch came from, if its notes were just fixed (T171).
  const rows = savedRows.map((b) => ({ ...b, splitEventId: b.splitEventId && (latestOf.get(rootId(b.splitEventId, replaces))?.id ?? b.splitEventId) }));
  type Row = (typeof rows)[number];
  const rowsById = new Map(rows.map((b) => [b.id, b]));
  const followed = new Set(
    active.flatMap((e) => (e.followsEventId ? [rootId(e.followsEventId, replaces)] : [])),
  );
  // The batch each split was logged on, also if it was undone.
  const splitBatchIds = new Map(
    allEvents.filter((e) => e.type === "split").map((e) => [e.id, e.batchId]),
  );
  const voidedIds = new Set(allEvents.map((e) => e.voidsEventId));

  const isSplitUndone = (b: Row) => b.splitEventId !== null && voidedIds.has(b.splitEventId);
  const originalOf = (b: Row) =>
    rowsById.get((b.splitEventId && splitBatchIds.get(b.splitEventId)) ?? "");
  /** The first batch, before any split. Itself if it was never split off. */
  const firstOf = (b: Row): Row => {
    const original = isSplitUndone(b) ? undefined : originalOf(b);
    return original ? firstOf(original) : b;
  };
  /** A batch's own events, after the history it carries on from the batch it was split from. */
  const historyOf = (b: Row): typeof allEvents => {
    const own = activeByBatch.get(b.id) ?? [];
    const original = isSplitUndone(b) ? undefined : originalOf(b);
    return original ? [...carriedOver(historyOf(original)), ...own] : own;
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

  // How many seeds of each pop came up, and which of its batches could still get a sprout date (T50).
  // One list per pop, like popStarts.
  const popSprouting = new Map(
    [...Map.groupBy(rows.filter((b) => b.seedPopId), (b) => b.seedPopId!)].map(([popId, pop]) => {
      const seeds = pop.map((b) => {
        const own = activeByBatch.get(b.id) ?? [];
        return { row: b, events: own, ...batchStatus(b.startingPlantCount, own) };
      });
      const isOneStrain = pop.every((b) => b.strainId === pop[0].strainId);
      const unsprouted = seeds
        .filter(
          (s) =>
            s.stage !== "Archived" &&
            s.plantCount > 0 &&
            !s.events.some((e) => e.type === "sprouted" || e.type === "split"),
        )
        .map(({ row }) => ({
          batchId: row.id,
          name: isOneStrain ? `#${row.phenoNumber}` : `${row.strainName} #${row.phenoNumber}`,
        }));
      return [popId, { sprouts: popSprouts(seeds), unsprouted }] as const;
    }),
  );

  const counted = rows.filter((b) => !isSplitUndone(b));
  const all = rows.map((b) => {
    const own = activeByBatch.get(b.id) ?? [];
    const history = historyOf(b);
    const split = own.find((e) => e.type === "split");
    const original = originalOf(b);
    const status = batchStatus(b.startingPlantCount, history);
    const phenoStatusNow = phenoStatus(b.isKeeper, decided.get(b.phenoId)?.latest);
    const ownTime = timeOf(b.phenoTime, b.isAutoflower);
    const lastWatered = history.findLast((e) => e.type === "watered");
    const earlierWatered = earlierWatering(history);
    const tagged = taggedByBatch.get(b.id) ?? [];
    const rooted = status.isRooted ? history.find((e) => e.type === "rooted") : undefined;
    return {
      ...b,
      ...status,
      /** Its plants that are different from the rest, and what a harvest does with them (T114). */
      tagged,
      /** The plants its weights are for: a plant left out is weighed apart. */
      yieldPlants: b.startingPlantCount - tagged.filter((p) => p.choice === "leave_out").length,
      /** The batch it was cut from (T63), which only the first batch before a split has. */
      motherBatchId: firstOf(b).motherBatchId,
      firstBatchId: firstOf(b).id,
      /** Keeper, candidate or dropped (T72), and if a mother of it may be there by mistake (T73). */
      phenoStatus: phenoStatusNow,
      isLetGo: isLetGo(phenoStatusNow, decided.get(b.phenoId)),
      /** When it rooted, only while it's still a clone. The first time, like daysToRoot. */
      rooted: rooted && { occurredAt: rooted.occurredAt, isEstimated: rooted.isEstimated },
      isSplitUndone: isSplitUndone(b),
      /** Every event that still counts, with the history from before a split. Oldest first. */
      history,
      /** Every event logged on this batch, also voided ones and voids. Oldest first. */
      logged: loggedByBatch.get(b.id) ?? [],
      stageStartedAt: stageStartedAt(history),
      stageStart: currentStageStart(history),
      isStageStartEstimated: isStageStartEstimated(history),
      sown: b.isAutoflower ? ageStart(history) : undefined,
      /** When it's ready (T47): its pheno's own time, or else the strain's. */
      flowerTime: ownTime ?? timeOf(b.strainTime, b.isAutoflower),
      isOwnFlowerTime: ownTime !== undefined,
      /** When each batch of its seed pop was sown, if it came from one. */
      pop: b.seedPopId ? popStarts.get(b.seedPopId) : undefined,
      popSprouts: b.seedPopId ? popSprouting.get(b.seedPopId)?.sprouts : undefined,
      /** The batches of its seed pop with no sprout date yet, itself too. */
      popUnsprouted: b.seedPopId ? popSprouting.get(b.seedPopId)?.unsprouted : undefined,
      /** What only some batches can log, for the Log event choices (T25b, T50). */
      canSprout:
        history.some((e) => e.type === "sown") && !history.some((e) => e.type === "sprouted"),
      canShowPistils: !b.isAutoflower && history.some((e) => e.type === "flipped"),
      /** A herm that counts, on this batch or carried over from the one it was split from (T124). */
      herm: hermOf(own, history, openItems(history, replaces)),
      /** In flower at some point, so it can be rated on its buds (FLOWER_ASPECTS). */
      /** Pollinated while it grew (T118): the last time, and whether its weights still count for its pheno. */
      pollinated: seededOf(history),
      hasFlowered: history.some((e) => e.type === "flipped" || e.type === "flowering"),
      /** Trainings waiting for a response and problems not dealt with, whatever the stage (T27, T116). */
      openItems: openItems(history, replaces),
      /** The last time it was watered by hand (T117). */
      lastWatered: lastWatered && { occurredAt: lastWatered.occurredAt, isEstimated: lastWatered.isEstimated, title: eventTitle(lastWatered)!, watering: lastWatered.watering, isOwn: own.includes(lastWatered) },
      /** The last one that was different, to offer next to it (T297). */
      earlierWatered: earlierWatered && { occurredAt: earlierWatered.occurredAt, watering: earlierWatered.watering, isOwn: own.includes(earlierWatered) },
      isClone: history.some((e) => e.type === "cloned"),
      /** Harvested or dried, so it can't be split: a weight belongs to one batch (splitBlocker). */
      isHarvested: !canBeSplit(history),
      splitFrom: original && { id: original.id, label: original.label },
      /** When it was split off. */
      splitAt: original && activeByBatch.get(original.id)?.find((e) => e.type === "split")?.occurredAt,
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
          /** Heights only (T25). */
          heightCm: e.heightCm,
          notes: e.notes,
          /** Tasks only (T18). */
          taskName: e.taskName ?? undefined,
          /** Ratings, problems, trainings and follow-ups (T116, T26, T27). */
          title: eventTitle(e, targetOf(e)),
          /** Waterings only (T117). */
          watering: e.watering,
          aspect: e.aspect,
          detail: e.detail,
          score: e.score,
          cloudyPercent: e.cloudyPercent,
          plantPart: e.plantPart,
          /** Trimmed weights and dry dones only (T81, T89). */
          trimGrams: e.trimGrams,
          larfGrams: e.larfGrams,
          outGrams: e.outGrams,
          meterReading: e.meterReading,
          /** Smoke reviews only (T29). */
          review: e.review,
          reviewer: e.reviewer,
          follows: e.type === "follow_up" ? followable(targetOf(e) ?? { type: "training" }) : undefined,
          /** Notes only (T61). */
          tagIds: e.tagIds,
          /** Moves only (T198). */
          isZoneFixed: (e.type === "moved" && wasZoneFixed(e, eventsById)) || undefined,
          // What the server refuses on an archived batch, so the form shows it too (T162).
          voidBlocker: archivedFixBlocker(e.type, status.stage) ?? voidBlocker(e.type, own) ?? leftBehindError(own, e) ?? (followable(e) && followed.has(rootId(e.id, replaces)) ? followedError(followable(e)!) : undefined),
          dateFixBlocker: archivedFixBlocker(e.type, status.stage) ?? dateFixBlocker(e.type, own),
          zoneFixBlocker: archivedFixBlocker(e.type, status.stage) ?? zoneFixBlocker(e.type),
          weightFixBlocker:
            archivedFixBlocker(e.type, status.stage, "weight") ?? voidBlocker(e.type, own),
        }))
        .reverse(),
    };
  });

  // Every stage event that can get a new date along with another batch's (T57), one list for the
  // whole page like popStarts. Batches from an undone split don't count, so they're left out.
  const stageEvents: StageEventOption[] = all
    .filter((b) => !b.isSplitUndone)
    .flatMap((b) =>
      (activeByBatch.get(b.id) ?? []).flatMap((e) => {
        const harvestMove = moveSavedWithHarvest(activeByBatch.get(b.id) ?? [], e);
        return isSharedStep(e.type) && !dateFixBlocker(e.type, activeByBatch.get(b.id) ?? [])
          ? [
              {
                eventId: e.id,
                batchId: b.id,
                type: e.type,
                occurredAt: e.occurredAt,
                isEstimated: e.isEstimated,
                weightGrams: e.weightGrams,
                name: `${b.strainName} #${b.phenoNumber}`,
                label: b.label,
                zoneId: b.zoneId,
                splitInto: b.splitInto?.length,
                isArchived: b.stage === "Archived",
                stage: b.stage,
                harvestMoveId: harvestMove?.id,
                isHarvestMoveZoneFixed:
                  (harvestMove && wasZoneFixed(harvestMove, eventsById)) || undefined,
                isHarvestMoveOnly:
                  (activeByBatch.get(b.id) ?? []).filter((m) => m.type === "moved").length <= 1,
              },
            ]
          : [];
      }),
    );

  // Notes that several batches share a line of, to fix it on all of them at once (T200).
  const sharedNotes = withSharedLines(
    all
      .filter((b) => !b.isSplitUndone)
      .flatMap((b) =>
        (activeByBatch.get(b.id) ?? []).flatMap((e): NoteOption[] => {
          const own = splitNotes(e).own;
          if (!own || !takesSharedNotes(e.type)) return [];
          return [
            {
              eventId: e.id,
              batchId: b.id,
              type: e.type,
              occurredAt: e.occurredAt,
              isEstimated: e.isEstimated,
              weightGrams: null,
              notes: own,
              tagIds: e.tagIds,
              name: `${b.strainName} #${b.phenoNumber}`,
              label: b.label,
              zoneId: b.zoneId,
              splitInto: b.splitInto?.length,
              isArchived: b.stage === "Archived",
              stage: b.stage,
            },
          ];
        }),
      ),
  );

  // Every move that can get another zone along with another batch's (T41b). A batch's own only:
  // those carried over from before a split are the original's.
  const moveEvents: MoveOption[] = all
    .filter((b) => !b.isSplitUndone)
    .flatMap((b) => {
      const own = activeByBatch.get(b.id) ?? [];
      return own.flatMap((e, i) =>
        e.type === "moved" && e.zoneId
          ? [
              {
                eventId: e.id,
                batchId: b.id,
                occurredAt: e.occurredAt,
                isEstimated: e.isEstimated,
                zoneId: e.zoneId,
                name: `${b.strainName} #${b.phenoNumber}`,
                label: b.label,
                currentZoneId: b.zoneId ?? undefined,
                hasLaterMove: own.slice(i + 1).some((later) => later.type === "moved"),
                isZoneFixed: wasZoneFixed(e, eventsById) || undefined,
                splitInto: b.splitInto?.length,
                isArchived: b.stage === "Archived",
              },
            ]
          : [],
      );
    });

  const tableOf = new Map(roomOptions.flatMap((r) => r.tables.flatMap((t) => t.zones.map((z) => [z.id, { tableId: t.id, sqFt: t.sqFt }] as const))));
  const spaces = batchSpaces(all.filter((b) => !b.splitInto && !b.isSplitUndone), tableOf);
  const withSpace = all.map((b) => ({ ...b, /** Its share of the table it was cut from, in square feet (T128). */ space: spaces.get(b.id) }));

  return { batches: withSpace, roomOptions, zoneNames, stageEvents, moveEvents, sharedNotes };
}

function seededOf(history: { type: string; occurredAt: Date; isEstimated: boolean; breeding?: BreedingText }[]) {
  const all = history.filter((e) => e.type === "pollinated");
  const last = all.at(-1);
  return last && { at: last.occurredAt, isEstimated: last.isEstimated, crossId: last.breeding?.crossId, isLeftOut: all.some((e) => !e.breeding?.countsInAverages) };
}

function hermOf(own: { id: string }[], history: { type: string }[], open: OpenItem[]): Herm | undefined {
  if (!history.some((e) => e.type === "herm")) return undefined;
  const herms = open.filter((i) => i.isHerm);
  if (herms.length === 0) return "dealt with";
  return herms.some((i) => own.some((e) => e.id === i.eventId)) ? "own" : "before split";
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

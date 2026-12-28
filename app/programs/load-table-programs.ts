import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { programChecks, programSteps, tablePrograms } from "@/db/schema";
import type { loadBatches } from "../batches/batch-data";
import type { RoomOption } from "../batches/batch-form";
import { canWater } from "../batches/watering";
import { loadRecipes } from "../recipes/recipe-data";
import { loadFeeding, loadReservoirs } from "../reservoirs/reservoir-data";
import { feedingNow } from "../reservoirs/reservoirs";
import { loadPrograms } from "./program-data";
import { arrivedOn, type LoadedProgram, newestRecipe } from "./programs";
import { latestVersions } from "./turns";

/** Every program that's on a table or reservoir in use, with its last turn and what's growing there. Server-side only. */
export async function loadTablePrograms(
  batches: Awaited<ReturnType<typeof loadBatches>>["batches"],
  rooms: RoomOption[],
): Promise<LoadedProgram[]> {
  const on = await db.select().from(tablePrograms).where(isNull(tablePrograms.removedAt)).orderBy(tablePrograms.createdAt);
  // Most grows never use these, and Home asks on every visit.
  if (on.length === 0) return [];
  const [programs, recipes, feeding, reservoirs, checks] = await Promise.all([
    loadPrograms(),
    loadRecipes(),
    loadFeeding(),
    loadReservoirs(),
    // The last turn of each.
    db
      .selectDistinctOn([programChecks.tableProgramId], {
        id: programChecks.id,
        tableProgramId: programChecks.tableProgramId,
        turn: programChecks.turn,
        day: programChecks.day,
        checkedAt: programChecks.checkedAt,
        isSkipped: programChecks.isSkipped,
        stepName: programChecks.stepName,
        eventIds: programChecks.eventIds,
        stepId: programSteps.id,
        position: programSteps.position,
        days: programSteps.days,
      })
      .from(programChecks)
      .innerJoin(programSteps, eq(programChecks.programStepId, programSteps.id))
      .innerJoin(tablePrograms, and(eq(programChecks.tableProgramId, tablePrograms.id), isNull(tablePrograms.removedAt)))
      .where(isNull(programChecks.removedAt))
      .orderBy(programChecks.tableProgramId, desc(programChecks.turn)),
  ]);
  const fed = feedingNow(feeding);
  // Re-dated since, e.g. a watering that was a day earlier (T300).
  const latest = await latestVersions(db, checks.flatMap((c) => c.eventIds));
  return on.flatMap((tp): LoadedProgram[] => {
    const program = programs.find((p) => p.id === tp.programId);
    const reservoir = tp.reservoirId ? reservoirs.find((r) => r.id === tp.reservoirId && !r.isHidden) : undefined;
    const room = rooms.find((r) => r.tables.some((t) => t.id === tp.tableId));
    const table = room?.tables.find((t) => t.id === tp.tableId);
    // A table that's hidden, or in a hidden room, has only hidden zones.
    if (!program || program.isHidden || program.steps.length === 0) return [];
    if (!reservoir && (!room || !table || table.zones.every((z) => z.isHidden))) return [];
    const last = checks.find((c) => c.tableProgramId === tp.id);
    const moved = last?.eventIds.flatMap((id) => latest.get(id) ?? []) ?? [];
    // Every table a reservoir feeds now (T286), or the one table.
    const on = reservoir ? rooms.flatMap((r) => r.tables).filter((t) => fed.get(t.id)?.reservoirId === reservoir.id) : [table!];
    const zoneIds = new Set(on.flatMap((t) => t.zones.map((z) => z.id)));
    const here = batches.filter((b) => !b.splitInto && !b.isSplitUndone && b.zoneId && zoneIds.has(b.zoneId) && canWater(b));
    return [
      {
        id: tp.id,
        programId: program.id,
        programName: program.name,
        kind: program.kind,
        tableId: reservoir?.id ?? table!.id,
        tableName: reservoir?.name ?? table!.name,
        roomId: room?.id ?? "",
        roomName: room?.name ?? "",
        isReservoir: !!reservoir,
        ownAmount: tp.amount !== null ? { amount: tp.amount, unit: tp.unit!, measuredAs: tp.measuredAs! } : reservoir?.capacityGallons ? { amount: reservoir.capacityGallons, unit: "gal", measuredAs: "total" } : undefined,
        startsOn: tp.startsOn,
        steps: program.steps.map((s) => {
          const recipe = s.recipeId ? newestRecipe(recipes, s.recipeId) : undefined;
          return { ...s, label: s.name ?? recipe?.name ?? "", recipe };
        }),
        last: last && {
          id: last.id, turn: last.turn, stepId: last.stepId, position: last.position, days: last.days, day: last.day, checkedAt: last.checkedAt, isSkipped: last.isSkipped, name: last.stepName,
          movedTo: moved.map((m) => m.occurredAt), isAllMoved: moved.length > 0 && moved.length === last.eventIds.length,
        },
        batches: here.map((b) => ({
          id: b.id,
          stage: b.stage,
          plantCount: b.plantCount,
          stageStartedAt: b.stageStartedAt,
          isStageStartEstimated: b.isStageStartEstimated,
          arrivedAt: arrivedOn(b.history.filter((e) => e.type === "moved"), zoneIds),
        })),
        fedBy: table && reservoirs.find((r) => r.id === fed.get(table.id)?.reservoirId)?.name,
      },
    ];
  });
}

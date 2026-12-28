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
import { arrivedOn, newestRecipe, nextTurn, type TableProgram } from "./programs";

/** Every program that's on a table in use, with its next turn and what's growing there. Server-side only. */
export async function loadTablePrograms(
  batches: Awaited<ReturnType<typeof loadBatches>>["batches"],
  rooms: RoomOption[],
): Promise<TableProgram[]> {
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
  return on.flatMap((tp): TableProgram[] => {
    const program = programs.find((p) => p.id === tp.programId);
    const room = rooms.find((r) => r.tables.some((t) => t.id === tp.tableId));
    const table = room?.tables.find((t) => t.id === tp.tableId);
    // A table that's hidden, or in a hidden room, has only hidden zones.
    if (!program || program.isHidden || !room || !table || table.zones.every((z) => z.isHidden)) return [];
    const last = checks.find((c) => c.tableProgramId === tp.id);
    const next = nextTurn(program.steps, tp.startsOn, last);
    if (!next) return [];
    const recipe = next.step.recipeId ? newestRecipe(recipes, next.step.recipeId) : undefined;
    const zoneIds = new Set(table.zones.map((z) => z.id));
    const here = batches.filter((b) => !b.splitInto && !b.isSplitUndone && b.zoneId && zoneIds.has(b.zoneId) && canWater(b));
    return [
      {
        id: tp.id,
        programId: program.id,
        programName: program.name,
        kind: program.kind,
        tableId: table.id,
        tableName: table.name,
        roomId: room.id,
        roomName: room.name,
        amount: tp.amount === null ? undefined : { amount: tp.amount, unit: tp.unit!, measuredAs: tp.measuredAs! },
        next: { turn: next.turn, due: next.due, stepId: next.step.id, name: next.step.name ?? recipe?.name ?? "", recipe },
        last: last && { id: last.id, day: last.day, checkedAt: last.checkedAt, isSkipped: last.isSkipped, name: last.stepName },
        batches: here.map((b) => ({
          id: b.id,
          stage: b.stage,
          plantCount: b.plantCount,
          stageStartedAt: b.stageStartedAt,
          isStageStartEstimated: b.isStageStartEstimated,
          arrivedAt: arrivedOn(b.history.filter((e) => e.type === "moved"), zoneIds),
        })),
        fedBy: reservoirs.find((r) => r.id === fed.get(table.id)?.reservoirId)?.name,
      },
    ];
  });
}

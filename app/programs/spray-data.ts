import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { programChecks, programs, programSteps, recipeProducts, sprayLabels, tablePrograms } from "@/db/schema";
import type { loadBatches } from "../batches/batch-data";
import { lastSprays, type Spray, type SprayLabel } from "./sprays";

type Batches = Awaited<ReturnType<typeof loadBatches>>["batches"];

/** What each product's label says, by name. Server-side only. */
export const loadSprayLabels = (): Promise<SprayLabel[]> =>
  db.select({ name: sprayLabels.name, reentryHours: sprayLabels.reentryHours, harvestDays: sprayLabels.harvestDays }).from(sprayLabels).orderBy(asc(sprayLabels.name));

/** What was last sprayed on these batches (T288), by batch ID, only those with something. `all` is every batch, for the history from before a split. */
export async function loadSprays(batches: Batches, all: Batches): Promise<Map<string, { label: string; sprays: Spray[] }>> {
  const turns = await db
    .select({ eventIds: programChecks.eventIds, name: programChecks.stepName, recipeId: programChecks.recipeId, stepRecipeId: programSteps.recipeId })
    .from(programChecks)
    .innerJoin(programSteps, eq(programSteps.id, programChecks.programStepId))
    .innerJoin(tablePrograms, eq(tablePrograms.id, programChecks.tableProgramId))
    .innerJoin(programs, eq(programs.id, tablePrograms.programId))
    .where(and(eq(programs.kind, "pest"), eq(programChecks.isSkipped, false), isNull(programChecks.removedAt)));
  // Most grows never use these.
  if (turns.length === 0) return new Map();
  // One from before T288 didn't save which version it was, so it's the step's own.
  const recipeOf = (t: (typeof turns)[number]) => t.recipeId ?? t.stepRecipeId;
  const recipeIds = [...new Set(turns.flatMap((t) => recipeOf(t) ?? []))];
  const [products, labels] = await Promise.all([
    recipeIds.length > 0 ? db.select().from(recipeProducts).where(inArray(recipeProducts.recipeId, recipeIds)).orderBy(asc(recipeProducts.position)) : [],
    loadSprayLabels(),
  ]);
  const mixed = turns.map((t) => {
    const inIt = products.filter((p) => p.recipeId === recipeOf(t)).map((p) => p.product);
    return { eventIds: t.eventIds, products: inIt.length > 0 ? inIt : [t.name] };
  });
  const logged = all.flatMap((b) => b.logged);
  return new Map(
    batches.flatMap((b) => {
      const sprays = lastSprays(b.history, logged, mixed, labels);
      return sprays.length > 0 ? [[b.id, { label: b.label, sprays }] as const] : [];
    }),
  );
}

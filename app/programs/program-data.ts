import { asc, isNull } from "drizzle-orm";
import { db } from "@/db";
import { programs, programSteps } from "@/db/schema";
import type { Program } from "./programs";

/** Every program by name, hidden ones too, with the steps it has now. Server-side only. */
export async function loadPrograms(): Promise<Program[]> {
  const [all, steps] = await Promise.all([
    db.select().from(programs),
    db.select().from(programSteps).where(isNull(programSteps.removedAt)).orderBy(asc(programSteps.position)),
  ]);
  return all
    .map((p) => ({
      id: p.id,
      name: p.name,
      kind: p.kind,
      isHidden: p.hiddenAt !== null,
      steps: steps
        .filter((s) => s.programId === p.id)
        .map(({ id, position, recipeId, name, days, fromDay, toDay, amount, unit, measuredAs }) => ({ id, position, recipeId, name, days, fromDay, toDay, amount, unit, measuredAs })),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
}

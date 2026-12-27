import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Transaction } from "@/app/batches/saved-events";
import { DEFAULT_USER_ID, programChecks, programs, programSteps, rooms, tablePrograms, tables } from "@/db/schema";
import { nextTurn } from "./programs";

// Turns of a table's program (T24), read and changed inside a save. Server-side only, not actions.
// Locks go batches in ID order, then the program, then the table's program.

export type ClaimedTurn = { id: string; tableProgramId: string; turn: number; stepId: string; /** As the page showed it. */ stepName: string; day: string };

const CHANGED = "The program was changed, so nothing was saved. The page is up to date again.";

/** The last turn that counts, with its step, also one that was taken out since. */
export async function lastTurn(tx: Transaction, tableProgramId: string) {
  const [last] = await tx
    .select({
      id: programChecks.id,
      turn: programChecks.turn,
      day: programChecks.day,
      stepId: programSteps.id,
      position: programSteps.position,
      days: programSteps.days,
    })
    .from(programChecks)
    .innerJoin(programSteps, eq(programChecks.programStepId, programSteps.id))
    .where(and(eq(programChecks.tableProgramId, tableProgramId), isNull(programChecks.removedAt)))
    .orderBy(desc(programChecks.turn))
    .limit(1);
  return last;
}

/**
 * Locks a table's program and checks that this turn is still the next one, on the step the page
 * showed. `isSaved` if this very tick went through before, and `wasTicked` if another phone's did.
 */
export async function claimTurn(tx: Transaction, { id, tableProgramId, turn, stepId, stepName, day }: ClaimedTurn) {
  const [found] = await tx.select({ programId: tablePrograms.programId }).from(tablePrograms).where(eq(tablePrograms.id, tableProgramId));
  if (!found) return { error: CHANGED };
  const [program] = await tx.select().from(programs).where(eq(programs.id, found.programId)).for("share");
  const [own] = await tx.select().from(tablePrograms).where(eq(tablePrograms.id, tableProgramId)).for("update");
  const [saved] = await tx.select({ removedAt: programChecks.removedAt }).from(programChecks).where(eq(programChecks.id, id));
  if (saved?.removedAt) return { error: "This was saved, then undone since, maybe on another phone. The page is up to date again, so tick it again if you need to." };
  if (saved) return { isSaved: true };
  const [table] = await tx
    .select({ hiddenAt: tables.hiddenAt, roomHiddenAt: rooms.hiddenAt })
    .from(tables)
    .innerJoin(rooms, eq(tables.roomId, rooms.id))
    .where(eq(tables.id, own.tableId));
  if (own.removedAt || program.hiddenAt || table.hiddenAt || table.roomHiddenAt) return { error: CHANGED };
  const steps = await tx
    .select()
    .from(programSteps)
    .where(and(eq(programSteps.programId, program.id), isNull(programSteps.removedAt)))
    .orderBy(asc(programSteps.position));
  const last = await lastTurn(tx, tableProgramId);
  if (last && last.turn >= turn) return { wasTicked: true };
  const next = nextTurn(steps, own.startsOn, last);
  if (!next || next.turn !== turn || next.step.id !== stepId) return { error: CHANGED };
  // An edit keeps the step, so one that was renamed isn't what the grower did. A recipe is checked by its ID.
  if (next.step.name !== null && next.step.name !== stepName) return { error: CHANGED };
  if (last && day < last.day) return { error: "That day is before the last turn of this program. Pick a later one." };
  return { program, step: next.step, tableId: own.tableId };
}

/** Takes these tables' programs off, e.g. once they're carried to another room (T66). They're locked already. */
export async function endPrograms(tx: Transaction, tableIds: string[]) {
  await tx
    .update(tablePrograms)
    .set({ removedAt: new Date(), removedBy: DEFAULT_USER_ID })
    .where(and(inArray(tablePrograms.tableId, tableIds), isNull(tablePrograms.removedAt)));
}

/** For a table that's removed: no batch ever stood on it, so its programs never logged anything. */
export async function removePrograms(tx: Transaction, tableIds: string[]) {
  const own = tx.select({ id: tablePrograms.id }).from(tablePrograms).where(inArray(tablePrograms.tableId, tableIds));
  await tx.delete(programChecks).where(inArray(programChecks.tableProgramId, own));
  await tx.delete(tablePrograms).where(inArray(tablePrograms.tableId, tableIds));
}

/** The names of the programs on a table now. */
export async function programsOn(tx: Transaction, tableId: string): Promise<string[]> {
  const rows = await tx
    .select({ name: programs.name })
    .from(tablePrograms)
    .innerJoin(programs, eq(tablePrograms.programId, programs.id))
    .where(and(eq(tablePrograms.tableId, tableId), isNull(tablePrograms.removedAt), isNull(programs.hiddenAt)))
    .orderBy(asc(programs.name));
  return rows.map((r) => r.name);
}

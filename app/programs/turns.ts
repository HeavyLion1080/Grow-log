import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Transaction } from "@/app/batches/saved-events";
import type { db } from "@/db";
import { DEFAULT_USER_ID, events, programChecks, programs, programSteps, reservoirs, rooms, tablePrograms, tables } from "@/db/schema";
import { doneDay, nextTurn } from "./programs";

// Turns of a table's program (T24), read and changed inside a save. Server-side only, not actions.
// Locks go batches in ID order, then the program, then the table's program.

export type ClaimedTurn = { id: string; tableProgramId: string; turn: number; stepId: string; /** As the page showed it. */ stepName: string; day: string; timeZone: string };

const CHANGED = "The program was changed, so nothing was saved. The page is up to date again.";

/** What each of these events is now, for those that were fixed since (T300): the last one logged in its place. */
export async function latestVersions(tx: Pick<typeof db, "select">, ids: string[]): Promise<Map<string, { id: string; occurredAt: Date }>> {
  const latest = new Map<string, { id: string; occurredAt: Date }>();
  let next = new Map(ids.map((id) => [id, id]));
  while (next.size > 0) {
    const rows = await tx.select({ id: events.id, replaces: events.replacesEventId, occurredAt: events.occurredAt }).from(events).where(inArray(events.replacesEventId, [...next.keys()]));
    const newer = new Map<string, string>();
    for (const r of rows) {
      const first = next.get(r.replaces!)!;
      latest.set(first, { id: r.id, occurredAt: r.occurredAt });
      newer.set(r.id, first);
    }
    next = newer;
  }
  return latest;
}

/** The last turn that counts, with its step, also one that was taken out since. */
export async function lastTurn(tx: Transaction, tableProgramId: string) {
  const [last] = await tx
    .select({
      id: programChecks.id,
      turn: programChecks.turn,
      day: programChecks.day,
      eventIds: programChecks.eventIds,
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
export async function claimTurn(tx: Transaction, { id, tableProgramId, turn, stepId, stepName, day, timeZone }: ClaimedTurn) {
  const [found] = await tx.select({ programId: tablePrograms.programId }).from(tablePrograms).where(eq(tablePrograms.id, tableProgramId));
  if (!found) return { error: CHANGED };
  const [program] = await tx.select().from(programs).where(eq(programs.id, found.programId)).for("share");
  const [own] = await tx.select().from(tablePrograms).where(eq(tablePrograms.id, tableProgramId)).for("update");
  const [saved] = await tx.select({ removedAt: programChecks.removedAt }).from(programChecks).where(eq(programChecks.id, id));
  if (saved?.removedAt) return { error: "This was saved, then undone since, maybe on another phone. The page is up to date again, so tick it again if you need to." };
  if (saved) return { isSaved: true };
  const [place] = own.tableId
    ? await tx
        .select({ hiddenAt: tables.hiddenAt, roomHiddenAt: rooms.hiddenAt })
        .from(tables)
        .innerJoin(rooms, eq(tables.roomId, rooms.id))
        .where(eq(tables.id, own.tableId))
    : await tx.select({ hiddenAt: reservoirs.hiddenAt, roomHiddenAt: reservoirs.hiddenAt }).from(reservoirs).where(eq(reservoirs.id, own.reservoirId!));
  if (own.removedAt || program.hiddenAt || place.hiddenAt || place.roomHiddenAt) return { error: CHANGED };
  const steps = await tx
    .select()
    .from(programSteps)
    .where(and(eq(programSteps.programId, program.id), isNull(programSteps.removedAt)))
    .orderBy(asc(programSteps.position));
  const saidLast = await lastTurn(tx, tableProgramId);
  const moved = saidLast ? [...(await latestVersions(tx, saidLast.eventIds)).values()] : [];
  const last = saidLast && { ...saidLast, day: doneDay(saidLast.day, moved.map((m) => m.occurredAt), moved.length > 0 && moved.length === saidLast.eventIds.length, timeZone) };
  if (last && last.turn >= turn) return { wasTicked: true };
  const next = nextTurn(steps, own.startsOn, last);
  // Which step fits the day of flower is worked out on the device (T289), so any step can be next then.
  const isByFlower = steps.some((s) => s.fromDay !== null);
  const step = isByFlower ? steps.find((s) => s.id === stepId) : next?.step;
  if (!next || !step || next.turn !== turn || step.id !== stepId) return { error: CHANGED };
  // An edit keeps the step, so one that was renamed isn't what the grower did. A recipe is checked by its ID.
  if (step.name !== null && step.name !== stepName) return { error: CHANGED };
  if (last && day < last.day) return { error: "That day is before the last turn of this program. Pick a later one." };
  return { program, step, tableId: own.tableId, reservoirId: own.reservoirId };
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

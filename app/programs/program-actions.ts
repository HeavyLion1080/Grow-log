"use server";

import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { DEFAULT_USER_ID, programs, programSteps, recipes, reservoirs, rooms, sprayLabels, tablePrograms, tables } from "@/db/schema";
import { readAmountFields } from "../batches/watering";
import { readProgram, stepValues } from "./programs";
import { labelValues, readLabels } from "./sprays";

export type ProgramState = { error?: string; ok?: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const field = (formData: FormData, name: string) => String(formData.get(name) ?? "");

/**
 * Adds a program, or changes the one with this ID (`isEdit`). Its steps are changed in place, so a
 * table goes on from the one it did last, and one that's taken out is only hidden. The ID comes from the device, so adding it twice saves it once.
 */
export async function saveProgram(formData: FormData): Promise<ProgramState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const id = field(formData, "id");
  const isEdit = field(formData, "isEdit") === "on";
  const recipeIds = formData.getAll("recipeId").map(String);
  const stepIds = formData.getAll("stepId").map(String);
  if (!UUID.test(id) || ![...recipeIds, ...stepIds].every((v) => !v || UUID.test(v))) return { error: "Reload the page and try again." };
  const read = readProgram(
    { name: field(formData, "name"), kind: field(formData, "kind") },
    { ids: stepIds, recipeIds, names: formData.getAll("stepName").map(String), days: formData.getAll("days").map(String),
      whens: formData.getAll("when").map(String), fromDays: formData.getAll("fromDay").map(String), toDays: formData.getAll("toDay").map(String),
      amounts: formData.getAll("amount").map(String), units: formData.getAll("unit").map(String), measuredAs: formData.getAll("measuredAs").map(String) },
  );
  if (read.error !== undefined) return { error: read.error };
  const { name, kind, steps } = read;

  let result: ProgramState;
  try {
    result = await db.transaction(async (tx): Promise<ProgramState> => {
      const picked = [...new Set(steps.flatMap((s) => s.recipeId ?? []))];
      if (picked.length > 0) {
        const found = await tx.select({ id: recipes.id }).from(recipes).where(inArray(recipes.id, picked));
        if (found.length < picked.length) return { error: "One of the recipes doesn't exist anymore. Nothing was saved." };
      }
      if (isEdit) {
        const [old] = await tx.select().from(programs).where(eq(programs.id, id)).for("update");
        if (!old) return { error: "That program doesn't exist." };
        const oldSteps = await tx
          .select()
          .from(programSteps)
          .where(and(eq(programSteps.programId, id), isNull(programSteps.removedAt)))
          .orderBy(asc(programSteps.position));
        // Changed since this form opened, e.g. on another phone. Its own save sent again is fine.
        const kept = steps.flatMap((s) => s.id ?? []);
        const isSame = stepValues(oldSteps.map((s) => ({ ...s, id: undefined }))) === stepValues(steps.map((s) => ({ ...s, id: undefined })));
        const isStale = stepValues(oldSteps) !== field(formData, "was") || new Set(kept).size < kept.length || !kept.every((k) => oldSteps.some((s) => s.id === k));
        if (isStale && !isSame) {
          return { error: "This program changed since this form opened, maybe on another device. Close the form and open it again. This change wasn't saved." };
        }
        if (kind !== "feeding") {
          const [tank] = await tx.select({ name: reservoirs.name }).from(tablePrograms).innerJoin(reservoirs, eq(tablePrograms.reservoirId, reservoirs.id)).where(and(eq(tablePrograms.programId, id), isNull(tablePrograms.removedAt))).limit(1);
          if (tank) return { error: `It's on ${tank.name}, and only a feeding program can be on a reservoir. Take it off there first.` };
        }
        await tx.update(programs).set({ name, kind }).where(eq(programs.id, id));
        if (isSame) return { ok: true };
        const gone = oldSteps.filter((s) => !kept.includes(s.id)).map((s) => s.id);
        if (gone.length > 0) await tx.update(programSteps).set({ removedAt: new Date() }).where(inArray(programSteps.id, gone));
        for (const [position, { id: stepId, ...s }] of steps.entries()) {
          if (stepId) await tx.update(programSteps).set({ ...s, position }).where(eq(programSteps.id, stepId));
        }
      } else {
        const added = await tx.insert(programs).values({ id, name, kind }).onConflictDoNothing({ target: programs.id }).returning({ id: programs.id });
        if (added.length === 0) return { ok: true };
      }
      const added = steps.flatMap(({ id: stepId, ...s }, position) => (stepId ? [] : [{ ...s, programId: id, position }]));
      if (added.length > 0) await tx.insert(programSteps).values(added);
      return { ok: true };
    });
  } catch (err) {
    if (isUniqueViolation(err, "programs_name_unique")) return { error: `There's already a program called ${name}. Nothing was saved.` };
    // Returned instead of thrown so the form keeps what was typed.
    console.error("saveProgram failed", err);
    return { error: "Couldn't save the program. Nothing was saved. Please try again." };
  }
  if (result.ok) refresh();
  return result;
}

/** Hides a program that isn't used any more, or brings it back. Not while it's on a table that's in use. */
export async function setProgramHidden({ id, isHidden }: { id: string; isHidden: boolean }): Promise<ProgramState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!UUID.test(String(id))) return { error: "Reload the page and try again." };
  let result: ProgramState;
  try {
    result = await db.transaction(async (tx): Promise<ProgramState> => {
      const [found] = await tx.select({ id: programs.id }).from(programs).where(eq(programs.id, id)).for("update");
      if (!found) return { error: "That program doesn't exist." };
      if (isHidden === true) {
        const on = await tx
          .select({ table: tables.name, room: rooms.name })
          .from(tablePrograms)
          .innerJoin(tables, eq(tablePrograms.tableId, tables.id))
          .innerJoin(rooms, eq(tables.roomId, rooms.id))
          .where(and(eq(tablePrograms.programId, id), isNull(tablePrograms.removedAt), isNull(tables.hiddenAt), isNull(rooms.hiddenAt)))
          .orderBy(asc(rooms.name), asc(tables.name));
        const tanks = await tx
          .select({ name: reservoirs.name })
          .from(tablePrograms)
          .innerJoin(reservoirs, eq(tablePrograms.reservoirId, reservoirs.id))
          .where(and(eq(tablePrograms.programId, id), isNull(tablePrograms.removedAt), isNull(reservoirs.hiddenAt)));
        if (tanks.length > 0) return { error: `It's still on ${tanks.map((t) => t.name).join(", ")}. Take it off there first, on the reservoir's page.` };
        if (on.length > 0) return { error: `It's still on ${on.map((t) => `${t.room} · ${t.table}`).join(", ")}. Take it off there first, on the room's Plants page.` };
      }
      await tx.update(programs).set({ hiddenAt: isHidden === true ? new Date() : null }).where(eq(programs.id, id));
      return { ok: true };
    });
  } catch (err) {
    if (isUniqueViolation(err, "programs_name_unique")) {
      return { error: "Another program has this name now. Rename that one first. Nothing was changed." };
    }
    console.error("setProgramHidden failed", err);
    return { error: `Couldn't ${isHidden ? "hide" : "bring back"} the program. Nothing was changed. Please try again.` };
  }
  if (result.ok) refresh();
  return result;
}

/** Puts a program on a table, or on a reservoir (T286). The ID comes from the device, so sending it twice saves it once. */
export async function addTableProgram(formData: FormData): Promise<ProgramState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const [id, tableId, programId, startsOn] = ["id", "tableId", "programId", "startsOn"].map((n) => field(formData, n));
  const reservoirId = field(formData, "reservoirId");
  if (!UUID.test(id) || !UUID.test(reservoirId || tableId)) return { error: "Reload the page and try again." };
  if (!UUID.test(programId)) return { error: "Pick a program." };
  if (!/^20\d\d-\d\d-\d\d$/.test(startsOn) || Number.isNaN(Date.parse(startsOn))) return { error: "Pick a valid date." };
  const amount = readAmountFields((n) => field(formData, n));
  if (amount.error !== undefined) return { error: amount.error };
  const values = { amount: amount.amount, unit: amount.unit, measuredAs: amount.measuredAs };
  let result: ProgramState;
  try {
    result = await db.transaction(async (tx): Promise<ProgramState> => {
      const [place] = reservoirId
        ? await tx.select({ hiddenAt: reservoirs.hiddenAt }).from(reservoirs).where(eq(reservoirs.id, reservoirId)).for("no key update")
        : await tx.select({ hiddenAt: tables.hiddenAt }).from(tables).where(eq(tables.id, tableId)).for("no key update");
      if (!place || place.hiddenAt) return { error: `That ${reservoirId ? "reservoir" : "table"} isn't used any more. Reload the page.` };
      const [program] = await tx.select().from(programs).where(eq(programs.id, programId)).for("share");
      if (!program || program.hiddenAt) return { error: "That program was hidden since. Reload the page and pick another." };
      if (reservoirId && program.kind !== "feeding") return { error: "Only a feeding program can be on a reservoir." };
      if (reservoirId && values.measuredAs === "per_plant") return { error: TANK_AMOUNT };
      await tx.insert(tablePrograms).values({ id, ...(reservoirId ? { reservoirId } : { tableId }), programId, startsOn, ...values, userId: DEFAULT_USER_ID }).onConflictDoNothing({ target: tablePrograms.id });
      return { ok: true };
    });
  } catch (err) {
    if (isUniqueViolation(err, "table_programs_once_per_reservoir")) return { error: "That program is on this reservoir already." };
    if (isUniqueViolation(err, "table_programs_once_per_table")) return { error: "That program is on this table already." };
    console.error("addTableProgram failed", err);
    return { error: "Couldn't save it. Nothing was saved. Please try again." };
  }
  if (result.ok) refresh();
  return result;
}

const TANK_AMOUNT = "A reservoir's amount is for the whole tank. Pick \"for all of them together\".";

/** Changes how much a table gets each time. What it got before stays as it was logged. */
export async function changeTableAmount(formData: FormData): Promise<ProgramState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const id = field(formData, "id");
  if (!UUID.test(id)) return { error: "Reload the page and try again." };
  const amount = readAmountFields((n) => field(formData, n));
  if (amount.error !== undefined) return { error: amount.error };
  const [on] = await db.select({ reservoirId: tablePrograms.reservoirId }).from(tablePrograms).where(eq(tablePrograms.id, id));
  if (on?.reservoirId && amount.measuredAs === "per_plant") return { error: TANK_AMOUNT };
  return changeTableProgram(id, { amount: amount.amount, unit: amount.unit, measuredAs: amount.measuredAs });
}

/** Takes a program off a table. What it logged stays. */
export async function takeOffProgram(id: string): Promise<ProgramState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!UUID.test(String(id))) return { error: "Reload the page and try again." };
  return changeTableProgram(id, { removedAt: new Date(), removedBy: DEFAULT_USER_ID });
}

/** Starts a table's program again at step 1 on a day (T290), e.g. for a new crop. What it logged stays. */
export async function restartProgram(id: string, day: string): Promise<ProgramState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!UUID.test(String(id)) || !/^20\d\d-\d\d-\d\d$/.test(String(day)) || Number.isNaN(Date.parse(day))) return { error: "Reload the page and try again." };
  let result: ProgramState;
  try {
    result = await db.transaction(async (tx): Promise<ProgramState> => {
      // Taken off and put on again, so its old turns stay with the old one.
      const [old] = await tx.update(tablePrograms).set({ removedAt: new Date(), removedBy: DEFAULT_USER_ID }).where(and(eq(tablePrograms.id, id), isNull(tablePrograms.removedAt))).returning();
      if (!old) return { error: "That program was changed just now. The page is up to date again." };
      const { tableId, reservoirId, programId, amount, unit, measuredAs } = old;
      await tx.insert(tablePrograms).values({ id: crypto.randomUUID(), tableId, reservoirId, programId, amount, unit, measuredAs, startsOn: day, userId: DEFAULT_USER_ID });
      return { ok: true };
    });
  } catch (err) {
    console.error("restartProgram failed", err);
    return { error: "Couldn't start it again. Nothing was changed. Please try again." };
  }
  refresh();
  return result;
}

async function changeTableProgram(id: string, values: Partial<typeof tablePrograms.$inferInsert>): Promise<ProgramState> {
  try {
    const changed = await db.update(tablePrograms).set(values).where(and(eq(tablePrograms.id, id), isNull(tablePrograms.removedAt))).returning({ id: tablePrograms.id });
    if (changed.length === 0) return { error: "That program isn't on the table any more. Reload the page." };
  } catch (err) {
    console.error("changeTableProgram failed", err);
    return { error: "Couldn't save it. Nothing was changed. Please try again." };
  }
  refresh();
  return { ok: true };
}

/** Saves what the labels of the products in the IPM programs say (T288), all at once. */
export async function saveSprayLabels(formData: FormData): Promise<ProgramState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const all = (name: string) => formData.getAll(name).map(String);
  const read = readLabels({ names: all("product"), hours: all("reentryHours"), days: all("harvestDays") });
  if (read.error !== undefined) return { error: read.error };
  if (read.labels.length === 0) return { error: "Reload the page and try again." };
  try {
    const isStale = await db.transaction(async (tx) => {
      const opened = new Map(all("product").map((name, i) => [name, all("opened")[i]]));
      const now = await tx.select().from(sprayLabels).for("update");
      // An old form would put back what another phone changed.
      if (now.some((l) => opened.has(l.name) && opened.get(l.name) !== labelValues(l))) return true;
      await tx
        .insert(sprayLabels)
        .values(read.labels)
        .onConflictDoUpdate({ target: sprayLabels.name, set: { reentryHours: sql`excluded.reentry_hours`, harvestDays: sql`excluded.harvest_days` } });
      return false;
    });
    if (isStale) return { error: "The labels were changed after you opened this form. Nothing was saved. Press Cancel, then open it again." };
  } catch (err) {
    console.error("saveSprayLabels failed", err);
    return { error: "Couldn't save the labels. Nothing was changed. Please try again." };
  }
  refresh();
  return { ok: true };
}

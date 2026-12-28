import { eq, inArray } from "drizzle-orm";
import { crosses, DEFAULT_USER_ID, events, phenos, pollen, seedLots } from "@/db/schema";
import { dayIn } from "../batches/event-time";
import { formatCalendarDay } from "../batches/format-day";
import { rootId } from "../batches/follow-ups";
import type { Transaction } from "../batches/saved-events";
import { type CrossFields, pollenAmount, pollenLeft, type PollenFields, readCross, readPollen } from "./crosses";

// What a pollination and a pollen entry save next to their event (T118, T119). Server-side only.

export const BREEDING_EVENTS = ["pollinated", "reversed", "pollen_collected"] as const;

export type BreedingFields = { cross?: CrossFields; pollen?: PollenFields };

/** Reads the form's extra fields, or nothing for any other event. */
export function readBreeding(type: unknown, get: (name: string) => string): { value: BreedingFields; error?: undefined } | { error: string } {
  if (type === "pollinated") {
    const read = readCross(get);
    return read.error !== undefined ? read : { value: { cross: read.value } };
  }
  if (type === "pollen_collected") {
    const read = readPollen(get);
    return read.error !== undefined ? read : { value: { pollen: read.value } };
  }
  return { value: {} };
}

/** The event this one was logged again for, back to its first version, and each version after it. */
async function versionsOf(tx: Transaction, batchId: string) {
  const rows = await tx.select({ id: events.id, type: events.type, replaces: events.replacesEventId, voids: events.voidsEventId, occurredAt: events.occurredAt }).from(events).where(eq(events.batchId, batchId));
  return { rows, replaces: new Map(rows.map((e) => [e.id, e.replaces])) };
}

/** Whether a cross's or pollen's event still counts, and when it was. Undefined if it was undone. */
export async function countingEvent(tx: Transaction, firstEventId: string) {
  const [first] = await tx.select({ batchId: events.batchId }).from(events).where(eq(events.id, firstEventId));
  if (!first) return undefined;
  const { rows, replaces } = await versionsOf(tx, first.batchId);
  const voided = new Set(rows.map((e) => e.voids));
  return rows.find((e) => e.type !== "voided" && !voided.has(e.id) && rootId(e.id, replaces) === firstEventId);
}

/** Why a cross can't be saved, or undefined. `crossId` is the one being changed: its own pollen doesn't count against it. */
export async function crossError(tx: Transaction, cross: CrossFields, { motherPhenoId, day, timeZone, crossId }: { motherPhenoId: string; day: string; timeZone: string; crossId?: string }): Promise<string | undefined> {
  const [mother] = await tx.select({ sex: phenos.sex }).from(phenos).where(eq(phenos.id, motherPhenoId));
  if (mother?.sex === "male") return "This pheno is marked male, so it can't make seeds. Log it on the mother.";
  if (cross.fatherPhenoId) {
    const [father] = await tx.select({ id: phenos.id }).from(phenos).where(eq(phenos.id, cross.fatherPhenoId));
    return father ? undefined : "That father isn't in the app any more. Reload the page.";
  }
  if (!cross.pollenId) return undefined;
  // Locked, so two phones can't use the same last vial.
  const [kept] = await tx.select().from(pollen).where(eq(pollen.id, cross.pollenId)).for("update");
  const collected = kept && (await countingEvent(tx, kept.eventId));
  if (!kept || !collected) return "That pollen isn't in the app any more. Reload the page.";
  const from = dayIn(timeZone, collected.occurredAt);
  if (day < from) return `That pollen was collected on ${formatCalendarDay(from)}. Pick that day or later.`;
  if (crossId === undefined && kept.goneOn) return "That pollen was thrown out. Pick other pollen.";
  if (cross.pollenUsed === null) return undefined;
  const used = await tx.select({ id: crosses.id, eventId: crosses.eventId, pollenId: crosses.pollenId, pollenUsed: crosses.pollenUsed }).from(crosses).where(eq(crosses.pollenId, kept.id));
  const counting = [];
  for (const c of used) if (c.id !== crossId && (await countingEvent(tx, c.eventId))) counting.push(c);
  const left = pollenLeft({ ...kept, goneOn: null }, counting);
  return cross.pollenUsed > left ? `There's only ${pollenAmount(left, kept.unit)} left of that pollen. If that's wrong, change how much there was on the Breeding page first.` : undefined;
}

/** Saves the cross or the pollen of a new event. */
export async function insertBreeding(tx: Transaction, eventId: string, { cross, pollen: kept }: BreedingFields) {
  if (cross) await tx.insert(crosses).values({ ...cross, eventId, userId: DEFAULT_USER_ID });
  if (kept) await tx.insert(pollen).values({ ...kept, eventId, userId: DEFAULT_USER_ID });
}

/** Why a pollination or pollen can't be taken back: something was made from it. */
export async function breedingVoidError(tx: Transaction, event: { id: string; type: string; batchId: string }): Promise<string | undefined> {
  if (event.type !== "pollinated" && event.type !== "pollen_collected") return undefined;
  const { replaces } = await versionsOf(tx, event.batchId);
  const root = rootId(event.id, replaces);
  // Locked, so nothing can be made from it on another phone meanwhile.
  await tx.select({ id: crosses.id }).from(crosses).where(eq(crosses.eventId, root)).for("update");
  await tx.select({ id: pollen.id }).from(pollen).where(eq(pollen.eventId, root)).for("update");
  if (event.type === "pollinated") {
    const [seeds] = await tx.select({ id: seedLots.id }).from(seedLots).innerJoin(crosses, eq(crosses.id, seedLots.crossId)).where(eq(crosses.eventId, root)).limit(1);
    return seeds && "Seeds of this cross are in the app. Remove those on the Breeding page first.";
  }
  const using = await tx.select({ eventId: crosses.eventId }).from(crosses).innerJoin(pollen, eq(pollen.id, crosses.pollenId)).where(eq(pollen.eventId, root));
  for (const c of using) if (await countingEvent(tx, c.eventId)) return "This pollen was used in a cross. Undo that pollination first, or change its father on the Breeding page.";
  return undefined;
}

/** Which of these phenos are the father of a cross, so they can't be removed. */
export async function fathersAmong(tx: Transaction, phenoIds: string[]): Promise<number[]> {
  const found = await tx
    .select({ number: phenos.number, eventId: crosses.eventId })
    .from(phenos)
    .innerJoin(crosses, eq(crosses.fatherPhenoId, phenos.id))
    .where(inArray(phenos.id, phenoIds));
  const numbers = new Set<number>();
  // One that was undone is on no page, so it couldn't be changed there either.
  for (const f of found) if (await countingEvent(tx, f.eventId)) numbers.add(f.number);
  return [...numbers].sort((a, b) => a - b);
}

/** Why seeds can't be popped from a lot, or undefined. Locks it, so two pops can't take the same last seeds. */
export async function seedLotError(tx: Transaction, lotId: string, { strainId, count }: { strainId: string; count: number }): Promise<string | undefined> {
  const [lot] = await tx.select().from(seedLots).where(eq(seedLots.id, lotId)).for("update");
  if (!lot || lot.strainId !== strainId.toLowerCase()) return "Those seeds aren't of this strain any more. Pick the seeds again.";
  const left = lot.seedCount - (await tx.$count(phenos, eq(phenos.seedLotId, lotId)));
  return count > left ? `There are only ${left} left of those seeds. If that's wrong, change how many there were on the Breeding page first.` : undefined;
}

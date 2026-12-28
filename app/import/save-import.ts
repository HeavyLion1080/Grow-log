import { createHash } from "node:crypto";
import { asc, isNull, sql } from "drizzle-orm";
import { batches, rooms, strains, tables, zones } from "@/db/schema";
import { dayIn } from "../batches/event-time";
import { insertBatchList } from "../batches/new-batches";
import type { Transaction } from "../batches/saved-events";
import { insertRoom, insertTable } from "../rooms/new-room";
import { insertStrain } from "../strains/new-strain";
import type { ExistingRoom, RoomMatch } from "./existing-rooms";
import { type Clock, type ImportPlan, nameKey } from "./import-plan";

// Server-side only. Reads and saves what the Import page needs (T75), with the forms' own save code.

/** What the app holds that an import could double, or undefined if it's empty enough for one. */
export async function readTaken(
  tx: Pick<Transaction, "$count">,
): Promise<{ strains: number; batches: number } | undefined> {
  const [strainCount, batchCount] = [await tx.$count(strains), await tx.$count(batches)];
  return strainCount > 0 || batchCount > 0 ? { strains: strainCount, batches: batchCount } : undefined;
}

/**
 * Makes every other save of a room, strain or batch wait until this one is done, so two imports
 * can't both find the app empty.
 */
export async function lockForImport(tx: Transaction): Promise<void> {
  await tx.execute(
    sql`LOCK TABLE ${rooms}, ${tables}, ${zones}, ${strains}, ${batches} IN SHARE ROW EXCLUSIVE MODE`,
  );
}

export async function readRooms(tx: Transaction): Promise<ExistingRoom[]> {
  const roomRows = await tx.select({ id: rooms.id, name: rooms.name, type: rooms.type, hiddenAt: rooms.hiddenAt }).from(rooms).orderBy(asc(rooms.id));
  const tableRows = await tx.select({ id: tables.id, name: tables.name, roomId: tables.roomId, hiddenAt: tables.hiddenAt }).from(tables).orderBy(asc(tables.id));
  const zoneRows = await tx.select({ id: zones.id, label: zones.label, tableId: zones.tableId }).from(zones).where(isNull(zones.hiddenAt)).orderBy(asc(zones.id));
  // The sheet has rows and columns, so a zone goes by its spot in them, not by its own label (T64).
  return roomRows.map(({ hiddenAt, ...r }) => ({
    ...r,
    isHidden: hiddenAt !== null,
    tables: tableRows
      .filter((t) => t.roomId === r.id)
      .map((t) => ({
        id: t.id,
        name: t.name,
        isHidden: t.hiddenAt !== null,
        zones: zoneRows.filter((z) => z.tableId === t.id).map(({ id, label }) => ({ id, label })),
      })),
  }));
}

/**
 * What the grower said yes to: everything that would be saved, where it goes and the day it was
 * worked out on, since guesses count back from today. A different sheet, room or day asks again.
 */
export function importKey(plan: ImportPlan, matches: RoomMatch[], clock: Clock): string {
  const text = JSON.stringify([
    clock,
    matches.map((m) => [m.existing?.id, m.tables.map((t) => t.existing?.id)]),
    plan.rooms,
    plan.strains,
    // An event dated today has the current time, so only its day counts.
    plan.batches.map((b) => ({
      ...b,
      events: b.events.map((e) => ({ ...e, occurredAt: dayIn(clock.timeZone, e.occurredAt) })),
    })),
  ]);
  return createHash("sha256").update(text).digest("hex");
}

/** Saves everything on the sheet. Rooms and tables the app already has are used as they are. */
export async function saveImport(tx: Transaction, plan: ImportPlan, matches: RoomMatch[]): Promise<void> {
  const zoneIds = new Map<string, string>();
  const zoneKey = (room: string, table: string, label: string) =>
    JSON.stringify([nameKey(room), nameKey(table), label]);

  for (const { planned: room, existing, tables: roomTables } of matches) {
    const keep = (table: string, made: { id: string; label: string }[]) => {
      for (const z of made) zoneIds.set(zoneKey(room.name, table, z.label), z.id);
    };
    const newTables = roomTables.filter((t) => !t.existing).map((t) => t.planned);
    for (const t of roomTables) if (t.existing) keep(t.planned.name, t.existing.zones);

    let roomId = existing?.id;
    if (!roomId) {
      roomId = crypto.randomUUID();
      const first = newTables.shift()!;
      keep(first.name, (await insertRoom(tx, { id: roomId, name: room.name, type: room.type }, first)).zones);
    }
    for (const t of newTables) keep(t.name, (await insertTable(tx, roomId, t)).zones);
  }

  const phenoIds = new Map<string, Map<number, string>>();
  for (const { phenoRows, ...fields } of plan.strains) {
    phenoIds.set(
      nameKey(fields.name),
      await insertStrain(tx, { id: crypto.randomUUID(), ...fields }, phenoRows),
    );
  }

  const popIds = new Map(plan.seedPops.map((p) => [p.key, crypto.randomUUID()]));
  const ids = new Map(plan.batches.map((b) => [b.row, crypto.randomUUID()]));
  await insertBatchList(
    tx,
    plan.batches.map((b) => {
      const phenoId = phenoIds.get(nameKey(b.strain))?.get(b.phenoNumber);
      const zoneId = zoneIds.get(zoneKey(b.room, b.table, b.zone));
      // The plan checked both, so this is a bug. Thrown, so nothing is saved.
      if (!phenoId || !zoneId) throw new Error(`Batches row ${b.row} has no saved pheno or zone.`);
      return {
        batch: {
          id: ids.get(b.row)!,
          phenoId,
          motherBatchId: b.motherRow === undefined ? undefined : ids.get(b.motherRow),
          label: b.label,
          startingPlantCount: b.plantCount,
          isMother: b.isMother,
          seedPopId: b.seedPop ? popIds.get(b.seedPop) : undefined,
        },
        zoneId,
        first: b.events,
      };
    }),
  );
}

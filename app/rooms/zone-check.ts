import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { batches, events, phenos, rooms, strains, tables, zones } from "@/db/schema";
import { readActiveEvents, type Transaction } from "../batches/saved-events";
import { zoneName } from "./zone-names";

// Server-side only. What's hidden can't be picked, and what's in use can't be hidden (T65, T68).

/**
 * Why plants can't be put in these zones, or undefined if they can. Locks the zones, which hiding
 * one waits for, so check it in the same transaction as the save, before any batch is locked: moving
 * a table locks its zones first too (T66).
 */
export async function zoneError(tx: Transaction, zoneIds: string[]): Promise<string | undefined> {
  const ids = [...new Set(zoneIds)];
  // In ID order, like every other lock on several zones.
  const found = await tx.select({ id: zones.id }).from(zones).where(inArray(zones.id, ids)).orderBy(asc(zones.id)).for("share");
  if (found.length < ids.length) return "That zone doesn't exist.";
  // Read after the lock, so a hide that was being saved counts.
  const all = await tx
    .select({
      label: zones.label, ownLabel: zones.ownLabel, table: tables.name, room: rooms.name,
      zoneHidden: zones.hiddenAt, tableHidden: tables.hiddenAt, roomHidden: rooms.hiddenAt,
    })
    .from(zones)
    .innerJoin(tables, eq(zones.tableId, tables.id))
    .innerJoin(rooms, eq(tables.roomId, rooms.id))
    .where(inArray(zones.id, ids));
  const hidden = all.find((z) => z.zoneHidden || z.tableHidden || z.roomHidden);
  if (!hidden) return undefined;
  return `${zoneName(hidden.room, hidden.table, hidden.ownLabel ?? hidden.label)} is hidden, so nothing was saved. Pick another zone, or ${
    hidden.zoneHidden ? "make its table bigger again on the Rooms page" : "bring it back on the Rooms page"
  } first.`;
}

/**
 * The current batches in these zones, dried ones too: what can't be left standing in a hidden zone.
 * By the same rule as isCurrent. Lock the zones first, so none can move in meanwhile.
 */
export async function batchesIn(tx: Transaction, zoneIds: string[]): Promise<{ id: string; zoneId: string; name: string }[]> {
  if (zoneIds.length === 0) return [];
  const moved = await tx.selectDistinct({ id: events.batchId }).from(events).where(inArray(events.zoneId, zoneIds));
  if (moved.length === 0) return [];
  const ids = moved.map((m) => m.id);
  const rows = await tx
    .select({ id: batches.id, label: batches.label, splitEventId: batches.splitEventId, number: phenos.number, strain: strains.name })
    .from(batches)
    .innerJoin(phenos, eq(batches.phenoId, phenos.id))
    .innerJoin(strains, eq(phenos.strainId, strains.id))
    .where(inArray(batches.id, ids))
    .orderBy(asc(strains.name), asc(phenos.number), asc(batches.label));
  const splitIds = rows.flatMap((b) => b.splitEventId ?? []);
  // Not one whose notes were fixed (T171): then a newer version of the split counts.
  const newer = alias(events, "newer");
  const undone = new Set(
    splitIds.length === 0
      ? []
      : (
          await tx
            .select({ id: events.voidsEventId })
            .from(events)
            .leftJoin(newer, eq(newer.replacesEventId, events.voidsEventId))
            .where(and(inArray(events.voidsEventId, splitIds), isNull(newer.id)))
        ).map((e) => e.id),
  );
  const active = Map.groupBy(await readActiveEvents(tx, ...ids), (e) => e.batchId);
  return rows.flatMap((b) => {
    const own = active.get(b.id) ?? [];
    const isGone = own.some((e) => e.type === "archived" || e.type === "split") || (b.splitEventId && undone.has(b.splitEventId));
    // Every batch made by a split has its own move, so its own events are enough.
    const zoneId = own.findLast((e) => e.type === "moved")?.zoneId;
    return !isGone && zoneId && zoneIds.includes(zoneId) ? [{ id: b.id, zoneId, name: `${b.strain} #${b.number} · ${b.label}` }] : [];
  });
}

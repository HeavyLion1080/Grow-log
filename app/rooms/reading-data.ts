import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { db } from "@/db";
import { readings, roomLights, roomTargets } from "@/db/schema";
import { conditionsWindow, type HistoryEvent, type ZoneRoom } from "./conditions";
import type { RoomReading } from "./readings";
import type { LightChange } from "./lights";
import { hasNight, type Target } from "./targets";

// Server-side only. Removed readings are left out everywhere.

const columns = {
  id: readings.id,
  // Only read on a room's rows, never a reservoir's (T20), so it's always set.
  roomId: sql<string>`${readings.roomId}`,
  takenAt: readings.takenAt,
  kind: readings.kind,
  tempC: readings.tempC,
  humidity: readings.humidity,
};

/** A room's readings, newest first, from a moment on or all of them. */
export async function loadRoomReadings(roomId: string, from?: Date): Promise<RoomReading[]> {
  return db
    .select(columns)
    .from(readings)
    .where(and(eq(readings.roomId, roomId), isNull(readings.removedAt), from && gte(readings.takenAt, from)))
    .orderBy(desc(readings.takenAt), desc(readings.createdAt));
}

/** Every room's targets that weren't removed (T86), the newest day first, with the room's lights if night has its own (T245). */
export async function loadTargets(roomIds?: string[]): Promise<Target[]> {
  if (roomIds?.length === 0) return [];
  const targets = db
    .select({
      id: roomTargets.id,
      roomId: roomTargets.roomId,
      fromDay: roomTargets.fromDay,
      tempLowC: roomTargets.tempLowC,
      tempHighC: roomTargets.tempHighC,
      humidityLow: roomTargets.humidityLow,
      humidityHigh: roomTargets.humidityHigh,
      vpdLow: roomTargets.vpdLow,
      vpdHigh: roomTargets.vpdHigh,
      dewPointLowC: roomTargets.dewPointLowC,
      dewPointHighC: roomTargets.dewPointHighC,
      nightTempLowC: roomTargets.nightTempLowC,
      nightTempHighC: roomTargets.nightTempHighC,
      nightHumidityLow: roomTargets.nightHumidityLow,
      nightHumidityHigh: roomTargets.nightHumidityHigh,
    })
    .from(roomTargets)
    .where(and(isNull(roomTargets.removedAt), roomIds && inArray(roomTargets.roomId, roomIds)))
    .orderBy(desc(roomTargets.fromDay));
  const [found, lights] = await Promise.all([targets, loadLights(roomIds)]);
  return found.map((t) => (hasNight(t) ? { ...t, lights: lights.filter((l) => l.roomId === t.roomId) } : t));
}

/** Every room's light changes that weren't removed (T16), or of some rooms, the newest day first. */
export async function loadLights(roomIds?: string[]): Promise<LightChange[]> {
  return db
    .select({ id: roomLights.id, roomId: roomLights.roomId, fromDay: roomLights.fromDay, hoursOn: roomLights.hoursOn, onAt: roomLights.onAt })
    .from(roomLights)
    .where(and(isNull(roomLights.removedAt), roomIds && inArray(roomLights.roomId, roomIds)))
    .orderBy(desc(roomLights.fromDay));
}

/**
 * Each room's newest reading, by room ID: one spot reading, or a day's low and high together
 * (`LatestReading`). Of one room, if given.
 */
export async function loadLatestReadings(roomId?: string): Promise<
  Map<string, RoomReading[]>
> {
  const newest = await db
    .selectDistinctOn([readings.roomId], columns)
    .from(readings)
    .where(and(isNull(readings.removedAt), roomId ? eq(readings.roomId, roomId) : isNotNull(readings.roomId)))
    .orderBy(
      asc(readings.roomId),
      desc(readings.takenAt),
      desc(readings.createdAt),
    );
  const days = newest.filter((r) => r.kind !== "spot");
  const pairs =
    days.length === 0
      ? []
      : await db
          .select(columns)
          .from(readings)
          .where(
            and(
              or(
                ...days.map((d) =>
                  and(
                    eq(readings.roomId, d.roomId),
                    eq(readings.takenAt, d.takenAt),
                  ),
                ),
              ),
              ne(readings.kind, "spot"),
              isNull(readings.removedAt),
            ),
          );
  return new Map(
    newest.map((r) => [
      r.roomId,
      r.kind === "spot"
        ? [r]
        : pairs.filter(
            (p) =>
              p.roomId === r.roomId &&
              p.takenAt.getTime() === r.takenAt.getTime(),
          ),
    ]),
  );
}

/** The readings of some rooms over a span of time, for a batch's conditions (`conditionsWindow`). */
export async function loadReadingsBetween(
  roomIds: string[],
  from: Date,
  to: Date,
): Promise<RoomReading[]> {
  if (roomIds.length === 0) return [];
  return db
    .select(columns)
    .from(readings)
    .where(
      and(
        inArray(readings.roomId, roomIds),
        gte(readings.takenAt, from),
        lte(readings.takenAt, to),
        isNull(readings.removedAt),
      ),
    )
    .orderBy(asc(readings.takenAt));
}

type RoomsWithZones = {
  id: string;
  name: string;
  tables: { zones: { id: string }[] }[];
}[];

/**
 * What a batch's page needs for its room conditions: the room of each zone it moved to, the
 * readings from those rooms while it was growing or drying, and their targets.
 */
export async function batchConditions(
  history: HistoryEvent[],
  roomList: RoomsWithZones,
): Promise<{ zoneRooms: ZoneRoom[]; readings: RoomReading[]; targets: Target[] } | undefined> {
  const window = conditionsWindow(history, new Date());
  if (!window) return undefined;
  const wanted = new Set(window.zoneIds);
  const zoneRooms = roomList.flatMap((room) =>
    room.tables.flatMap((t) =>
      t.zones
        .filter((z) => wanted.has(z.id))
        .map((z) => ({ zoneId: z.id, roomId: room.id, roomName: room.name })),
    ),
  );
  const roomIds = [...new Set(zoneRooms.map((z) => z.roomId))];
  const [found, targets] = await Promise.all([
    loadReadingsBetween(roomIds, window.from, window.to),
    loadTargets(roomIds),
  ]);
  return { zoneRooms, readings: found, targets };
}

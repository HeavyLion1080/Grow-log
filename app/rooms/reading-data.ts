import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  ne,
  or,
} from "drizzle-orm";
import { db } from "@/db";
import { readings } from "@/db/schema";
import {
  dryWindow,
  type HistoryEvent,
  type RoomReading,
  type ZoneRoom,
} from "./readings";

// Server-side only. Removed readings are left out everywhere.

const columns = {
  id: readings.id,
  roomId: readings.roomId,
  takenAt: readings.takenAt,
  kind: readings.kind,
  tempC: readings.tempC,
  humidity: readings.humidity,
};

/** A room's readings, newest first. */
export async function loadRoomReadings(roomId: string): Promise<RoomReading[]> {
  return db
    .select(columns)
    .from(readings)
    .where(and(eq(readings.roomId, roomId), isNull(readings.removedAt)))
    .orderBy(desc(readings.takenAt), desc(readings.createdAt));
}

/**
 * Each room's newest reading, by room ID: one spot reading, or a day's low and high together
 * (`LatestReading`).
 */
export async function loadLatestReadings(): Promise<
  Map<string, RoomReading[]>
> {
  const newest = await db
    .selectDistinctOn([readings.roomId], columns)
    .from(readings)
    .where(isNull(readings.removedAt))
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

/** The readings of some rooms over a span of time, for a batch's dry (`dryWindow`). */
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
 * What a batch's page needs for its dry conditions: the room of each zone it moved to, and the
 * readings from those rooms around its dry. Undefined if it was never harvested.
 */
export async function dryReadings(
  history: HistoryEvent[],
  roomList: RoomsWithZones,
): Promise<{ zoneRooms: ZoneRoom[]; readings: RoomReading[] } | undefined> {
  const window = dryWindow(history, new Date());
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
  return {
    zoneRooms,
    readings: await loadReadingsBetween(roomIds, window.from, window.to),
  };
}

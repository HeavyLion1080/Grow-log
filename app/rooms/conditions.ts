import type { Stage } from "../batches/batch-status";
import type { Clock, NotedEvent } from "../batches/day-counter";
import { dayIn } from "../batches/event-time";
import { stageLengths } from "../batches/stage-lengths";
import { readingDay, type RoomReading } from "./readings";
import { measuresFor, partsOf, targetOn, type Part, type Target } from "./targets";

// The air a batch was in, stage by stage (T22), from the rooms its moves put it in. Worked out in
// the browser, since days follow the device's calendar.

export type ZoneRoom = { zoneId: string; roomId: string; roomName: string };
export type HistoryEvent = NotedEvent & { zoneId: string | null };

export type RoomDay = {
  roomId: string;
  roomName: string;
  /** The move that put the batch in this room is a guess. */
  isEstimated: boolean;
  readings: RoomReading[];
  parts: Part[];
};

export type StageConditions = {
  /** The stage, then any after it that were never logged, like on Day counts. */
  stages: [Stage, ...Stage[]];
  /** Undefined if the start date is unknown. */
  startDay?: string;
  /** The day the next stage started, or it was split, archived or dry. Today while it's in this stage. */
  endDay: string;
  isCurrent: boolean;
  /** As on Day counts: today's day number, or how long the stage was. Undefined if the start is unknown. */
  length?: number;
  isEstimated: boolean;
  /**
   * Each calendar day of it, oldest first, with the room or rooms the batch was in. The day the
   * next stage started belongs to that one. If no stage follows, the last day is here too.
   */
  days: { day: string; rooms: RoomDay[] }[];
  /** Every room it was in during the stage, in the order it got there. */
  rooms: { roomId: string; roomName: string }[];
  /** All its readings together. */
  parts: Part[];
  daysWithReadings: number;
  /** Days with a reading outside the room's target. */
  daysOff: number;
};

/** The day after a calendar day (YYYY-MM-DD). */
function nextDay(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

/**
 * The conditions in every stage the batch has been in, oldest first. A stage it came back to, e.g.
 * after a reveg, is there twice. Each day, the batch was in the room of its last move before that
 * day and the room of every move on it, so on a move day both rooms count. `history` is the
 * batch's events that count, with the history from before a split, oldest first, as on its page.
 */
export function stageConditions(
  history: HistoryEvent[],
  zoneRooms: ZoneRoom[],
  readings: RoomReading[],
  clock: Clock,
  targets: Target[] = [],
): StageConditions[] {
  const { timeZone } = clock;
  const roomOfZone = new Map(zoneRooms.map((z) => [z.zoneId, z]));
  const moves = history.flatMap((e) => {
    const room = e.type === "moved" && e.zoneId ? roomOfZone.get(e.zoneId) : undefined;
    return room ? [{ day: dayIn(timeZone, e.occurredAt), room, isEstimated: Boolean(e.isEstimated) }] : [];
  });
  const readingsByRoomDay = new Map<string, RoomReading[]>();
  for (const r of readings.toSorted((a, b) => a.takenAt.getTime() - b.takenAt.getTime())) {
    const key = `${r.roomId} ${readingDay(r, timeZone)}`;
    const list = readingsByRoomDay.get(key);
    if (list) list.push(r);
    else readingsByRoomDay.set(key, [r]);
  }

  return stageLengths(history, clock).map((length, i, all) => {
    const { stages, start, endedAt, days: dayCount, isEstimated } = length;
    const firstDay = dayIn(timeZone, start.occurredAt);
    const endDay = endedAt ? dayIn(timeZone, endedAt) : clock.today;
    // Dried and archived have no days of their own, so then the last day is still this stage's.
    const isFollowed = endedAt !== undefined && all[i + 1]?.start.occurredAt.getTime() === endedAt.getTime();

    const days: { day: string; rooms: Omit<RoomDay, "parts">[] }[] = [];
    const rooms: StageConditions["rooms"] = [];
    // Days are YYYY-MM-DD, so they compare as text.
    for (let day = firstDay; isFollowed ? day < endDay : day <= endDay; day = nextDay(day)) {
      const before = moves.findLast((m) => m.day < day);
      const roomDays: Omit<RoomDay, "parts">[] = [];
      for (const move of [...(before ? [before] : []), ...moves.filter((m) => m.day === day)]) {
        const { roomId, roomName } = move.room;
        const found = roomDays.find((r) => r.roomId === roomId);
        if (found) {
          found.isEstimated ||= move.isEstimated;
          continue;
        }
        roomDays.push({
          roomId,
          roomName,
          isEstimated: move.isEstimated,
          readings: readingsByRoomDay.get(`${roomId} ${day}`) ?? [],
        });
        if (!rooms.some((r) => r.roomId === roomId)) rooms.push({ roomId, roomName });
      }
      days.push({ day, rooms: roomDays });
    }

    const judged = (day: string, room: Omit<RoomDay, "parts">) => {
      if (room.readings.length === 0) return [];
      const target = targetOn(targets, room.roomId, day);
      return room.readings.map((reading) => ({ reading, target }));
    };
    const everything = days.flatMap((d) => d.rooms.flatMap((r) => judged(d.day, r)));
    const measures = measuresFor(stages[0] === "Drying", [...new Set(everything.map((r) => r.target))]);
    const daysWithParts = days.map((d) => ({
      day: d.day,
      rooms: d.rooms.map((r) => ({ ...r, parts: partsOf(judged(d.day, r), measures) })),
    }));
    return {
      stages,
      startDay: dayCount === undefined ? undefined : firstDay,
      endDay,
      isCurrent: !endedAt,
      length: dayCount,
      isEstimated,
      days: daysWithParts,
      rooms,
      parts: partsOf(everything, measures),
      daysWithReadings: days.filter((d) => d.rooms.some((r) => r.readings.length > 0)).length,
      daysOff: daysWithParts.filter((d) => d.rooms.some((r) => r.parts.some((p) => p.off.length > 0))).length,
    };
  });
}

/**
 * What the server loads for it: every zone the batch moved to, and a time span wide enough for any
 * time zone, until its last stage ended. Undefined for a batch with no stage yet.
 */
export function conditionsWindow(
  history: HistoryEvent[],
  now: Date,
): { zoneIds: string[]; from: Date; to: Date } | undefined {
  // Which days they are doesn't matter here, only when the first starts and the last ends.
  const lengths = stageLengths(history, { today: now.toISOString().slice(0, 10), timeZone: "UTC" });
  const [first, last] = [lengths[0], lengths.at(-1)];
  if (!first || !last) return undefined;
  const slack = 36 * 3_600_000;
  return {
    zoneIds: [...new Set(history.flatMap((e) => (e.type === "moved" && e.zoneId ? [e.zoneId] : [])))],
    from: new Date(first.start.occurredAt.getTime() - slack),
    to: new Date((last.endedAt ?? now).getTime() + slack),
  };
}

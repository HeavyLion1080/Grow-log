import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { choreChecks, chores, rooms } from "@/db/schema";
import type { Chore } from "./chores";

// Server-side only.

/** The chores of every room that isn't hidden, or of one room, each with its newest check. */
export async function loadChores(roomId?: string): Promise<Chore[]> {
  const [list, checks] = await Promise.all([
    db
      .select({ id: chores.id, roomId: rooms.id, roomName: rooms.name, name: chores.name, everyDays: chores.everyDays, firstDay: chores.firstDay })
      .from(chores)
      .innerJoin(rooms, eq(chores.roomId, rooms.id))
      .where(and(isNull(chores.removedAt), roomId ? eq(chores.roomId, roomId) : isNull(rooms.hiddenAt)))
      .orderBy(asc(rooms.createdAt), asc(rooms.name), asc(chores.createdAt)),
    db
      .selectDistinctOn([choreChecks.choreId], { choreId: choreChecks.choreId, id: choreChecks.id, day: choreChecks.day, isSkipped: choreChecks.isSkipped })
      .from(choreChecks)
      .where(isNull(choreChecks.removedAt))
      .orderBy(asc(choreChecks.choreId), desc(choreChecks.day)),
  ]);
  const last = new Map(checks.map(({ choreId, ...check }) => [choreId, check]));
  return list.map((c) => ({ ...c, last: last.get(c.id) }));
}

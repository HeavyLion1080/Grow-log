import { dayIn } from "../batches/event-time";
import type { Stage } from "../batches/batch-status";
import { targetOn } from "./targets";

// A room's light schedule (T16). Plain functions, safe for client components.

/** The hours on out of 24 a room's lights run from a day on. */
export type LightChange = { id: string; roomId: string; fromDay: string; hoursOn: number };

/** The ready-made ones. Any other, in half hours, can be typed. */
export const LIGHT_HOURS = [18, 12, 20, 24, 0];

/** "12/12", hours on over hours off. */
export const lightText = (hoursOn: number) => `${hoursOn}/${24 - hoursOn}`;

/**
 * The schedule a room is on, and since when. Logging the same hours again doesn't start it over:
 * it counts from the first of the changes in a row with those hours.
 */
export function lightsNow(lights: LightChange[], roomId: string, today: string): { hoursOn: number; since: string } | undefined {
  const now = targetOn(lights, roomId, today);
  if (!now) return undefined;
  let since = now.fromDay;
  const before = lights
    .filter((l) => l.roomId === roomId && l.fromDay < now.fromDay)
    .sort((a, b) => (a.fromDay < b.fromDay ? 1 : -1));
  for (const l of before) {
    if (l.hoursOn !== now.hoursOn) break;
    since = l.fromDay;
  }
  return { hoursOn: now.hoursOn, since };
}

/** The typed hours on, or why they can't be saved. */
export function readHoursOn(text: string): { value: number; error?: undefined } | { value?: undefined; error: string } {
  const value = Number(text.trim().replace(",", "."));
  if (text.trim() === "" || Number.isNaN(value)) return { error: "Pick a schedule, or type how many hours the lights are on." };
  if (value < 0 || value > 24) return { error: "Hours on can only be 0 to 24." };
  if (!Number.isInteger(value * 2)) return { error: "Use whole or half hours, e.g. 12 or 12.5." };
  return { value };
}

/** A batch in the room now, for the question after a flip. */
export type RoomBatch = {
  stage?: Stage;
  isAutoflower: boolean;
  isMother: boolean;
  plantCount: number;
  stageStartedAt?: Date;
  /** When it came into this room, for the stay it's on now. */
  arrivedAt?: Date;
};

/** More hours than this isn't a flowering schedule. */
const MAX_FLOWER_HOURS = 14;

/**
 * Whether to ask about the lights (T16): plants that flower by the lights are in flower here, but
 * today's schedule isn't known or is too long. `day` is the newest flip of those that were in this
 * room by then, or else today, since the room's own change isn't known. Never before the change it's
 * on now, or the new one would end where that one starts. Never logged by itself.
 */
export function flipQuestion(
  lights: LightChange[],
  roomId: string,
  batches: RoomBatch[],
  { today, timeZone }: { today: string; timeZone: string },
): { flipped: number; day: string; inVeg: number; mothers: number } | undefined {
  const now = targetOn(lights, roomId, today);
  if (now && now.hoursOn <= MAX_FLOWER_HOURS) return undefined;
  const here = batches.filter((b) => b.plantCount > 0 && !b.isAutoflower);
  const flipped = here.filter((b) => b.stage === "Flower" && !b.isMother);
  if (flipped.length === 0) return undefined;
  const flips = flipped.flatMap((b) => {
    if (!b.stageStartedAt || !b.arrivedAt) return [];
    const day = dayIn(timeZone, b.stageStartedAt);
    return dayIn(timeZone, b.arrivedAt) <= day ? [day] : [];
  });
  const flipDay = flips.sort().at(-1) ?? today;
  return {
    flipped: flipped.length,
    day: now && now.fromDay > flipDay ? now.fromDay : flipDay,
    inVeg: here.filter((b) => b.stage === "Veg" && !b.isMother).length,
    mothers: here.filter((b) => b.isMother).length,
  };
}

/** When a batch came into a room for the stay it's on now: the first of its last moves in a row there. */
export function arrivedIn(history: { type: string; zoneId?: string | null; occurredAt: Date }[], roomZones: ReadonlySet<string>): Date | undefined {
  let arrived: Date | undefined;
  for (const e of history) {
    if (e.type !== "moved" || !e.zoneId) continue;
    arrived = roomZones.has(e.zoneId) ? (arrived ?? e.occurredAt) : undefined;
  }
  return arrived;
}

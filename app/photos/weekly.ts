import { type DayEvent, daysBetween, isUnknownStart, type NotedEvent, stagePeriods } from "../batches/day-counter";
import { dayIn } from "../batches/event-time";
import type { ShownPhoto } from "./photo-rules";

// Weekly photos in flower (T32). Plain functions, for the device, which knows what day it is.

/**
 * The week of flower a day is in, 0 before flower, or undefined after it or if the start isn't known.
 * Autoflowers go by the day they started flowering, like every other batch.
 */
export function flowerWeek(events: (DayEvent & NotedEvent)[], day: string, timeZone: string): number | undefined {
  const period = stagePeriods(events.filter((e) => dayIn(timeZone, e.occurredAt) <= day)).at(-1);
  if (!period || period.stage === "Seedling" || period.stage === "Clone" || period.stage === "Veg") return 0;
  if (period.stage !== "Flower" || isUnknownStart(period.start)) return undefined;
  return Math.ceil((daysBetween(dayIn(timeZone, period.startedAt), day) + 1) / 7);
}

/** The week that still needs a photo today, if there is one. */
export function weekDue(events: (DayEvent & NotedEvent)[], photoTimes: Date[], today: string, timeZone: string): number | undefined {
  const week = flowerWeek(events, today, timeZone);
  if (!week) return undefined;
  return photoTimes.some((t) => flowerWeek(events, dayIn(timeZone, t), timeZone) === week) ? undefined : week;
}

export type WeekOf<B> = { week: number; shots: { batch: B; photo: ShownPhoto }[] };

/**
 * A run's photos lined up by week of flower, the newest of each batch per week. Week 0 is before
 * flower. A photo of one plant or one problem only stands in if the batch has no other that week.
 */
export function photosByWeek<B extends { events: (DayEvent & NotedEvent)[]; photos: ShownPhoto[] }>(batches: B[], timeZone: string): WeekOf<B>[] {
  const weeks = new Map<number, WeekOf<B>["shots"]>();
  for (const batch of batches) {
    const byWeek = Map.groupBy(batch.photos, (p) => flowerWeek(batch.events, dayIn(timeZone, p.takenAt), timeZone));
    for (const [week, photos] of byWeek) {
      if (week === undefined) continue;
      const photo = photos.findLast((p) => !p.eventId && !p.plant) ?? photos.findLast((p) => !p.eventId) ?? photos.at(-1)!;
      weeks.set(week, [...(weeks.get(week) ?? []), { batch, photo }]);
    }
  }
  return [...weeks].sort(([a], [b]) => a - b).map(([week, shots]) => ({ week, shots }));
}

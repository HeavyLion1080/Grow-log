import { isPutAway } from "../batches/batch-status";
import { stagePeriods, daysBetween, type DayEvent } from "../batches/day-counter";
import { dayIn } from "../batches/event-time";

// Plain rules for photos (T31), used on the device and the server.

/** The most one photo's file may be. A full 12-megapixel photo is about 5 MB. */
export const MAX_PHOTO_BYTES = 20_000_000;
export const MAX_SMALL_BYTES = 1_000_000;
/** Neon's free plan holds 5 GB for the whole project, so uploads stop well before that. */
export const MAX_TOTAL_BYTES = 4_000_000_000;
/** Long side of the small copy that lists show, since free downloads are 5 GB a month. */
export const SMALL_SIDE = 480;
/** The biggest canvas an iPhone draws. */
const MAX_PIXELS = 16_777_216;
/** Late flower: week 7 on. */
const LATE_FLOWER_DAY = 43;

/**
 * The longest side a photo is kept at, or undefined for full size (from Abdul, Dec 28): 720p before
 * flower, sharper in flower, and full size from week 7 of flower and at or after the harvest, when
 * the buds are what's looked at. Goes by the day the photo was taken.
 */
export function longSideFor(events: DayEvent[], day: string, timeZone: string): number | undefined {
  // Up to and with that day, so a photo from the harvest day is full size.
  const period = stagePeriods(events.filter((e) => dayIn(timeZone, e.occurredAt) <= day)).at(-1);
  if (!period) return 1280;
  if (period.stage === "Flower") {
    return daysBetween(dayIn(timeZone, period.startedAt), day) + 1 >= LATE_FLOWER_DAY ? undefined : 1920;
  }
  // An archived batch may have been tossed in veg, but then there's hardly a photo to save space on.
  return period.stage === "Drying" || isPutAway(period.stage) || period.stage === "Archived" ? undefined : 1280;
}

/** What to draw a photo at. Never bigger than it is. */
export function fitSize(width: number, height: number, longSide?: number): { width: number; height: number } {
  const scale = Math.min(
    1,
    longSide ? longSide / Math.max(width, height) : 1,
    Math.sqrt(MAX_PIXELS / (width * height)),
  );
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
}

export type ShownPhoto = {
  id: string;
  takenAt: Date;
  caption: string | null;
  width: number;
  height: number;
  /** What it goes with (T335), by the event's first version. */
  eventId?: string | null;
  /** The one plant it's of (T319). */
  plant?: { id: string; code: number };
  /** Taken before the split, on another batch. */
  loggedOn?: string;
};
export type PhotoGroup = { key: string; day: string; caption: string | null; plant?: ShownPhoto["plant"]; takenAt: Date; photos: ShownPhoto[] };

/** Photos of the same day with the same caption stand together, newest first, each group in the order taken. */
export function photoGroups(photos: ShownPhoto[], timeZone: string): PhotoGroup[] {
  const groups = new Map<string, PhotoGroup>();
  for (const photo of photos.toSorted((a, b) => a.takenAt.getTime() - b.takenAt.getTime())) {
    const day = dayIn(timeZone, photo.takenAt);
    const key = `${day} ${photo.loggedOn ?? ""} ${photo.plant?.id ?? ""} ${photo.caption ?? ""}`;
    const group = groups.get(key) ?? { key, day, caption: photo.caption, plant: photo.plant, takenAt: photo.takenAt, photos: [] };
    group.photos.push(photo);
    group.takenAt = photo.takenAt;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.takenAt.getTime() - a.takenAt.getTime());
}

/**
 * The day a camera wrote into a photo, as YYYY-MM-DD, or undefined. Read as text from the start of the
 * file, where JPEG and HEIC both keep it as "2026:12:03 18:40:12".
 */
export function dayInFile(start: ArrayBuffer): string | undefined {
  const text = new TextDecoder("latin1").decode(start);
  // The earliest, since an edited photo also has the day it was edited.
  return [...text.matchAll(/(20\d\d):(0[1-9]|1[0-2]):(0[1-9]|[12]\d|3[01]) [0-2]\d:[0-5]\d:[0-5]\d/g)].map((m) => m.slice(1).join("-")).sort().at(0);
}

// Plain constants, safe to import from client components (no Drizzle imports).

/**
 * What a task's day number counts from (T17). Sown is only for autoflowers, which go by age. For
 * "harvest" (T240) the days count back from the expected harvest, so `day` is the last one.
 */
export const COUNTS_FROM = ["veg", "flower", "sown", "clone", "drying", "dried", "harvest"] as const;
export type CountsFrom = (typeof COUNTS_FROM)[number];

/** Which part of the day a task belongs to (T19). */
export const CHECK_INS = ["start", "garden", "end"] as const;
export type CheckIn = (typeof CHECK_INS)[number];
export const CHECK_IN_NAMES: Record<CheckIn, string> = {
  start: "Start of day",
  garden: "Garden time",
  end: "End of day",
};

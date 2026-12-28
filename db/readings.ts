// Plain constants, safe to import from client components (no Drizzle imports).

/** Where a reading came from. `ac_infinity` is added with that import. */
export const READING_SOURCES = ["manual"] as const;
export type ReadingSource = (typeof READING_SOURCES)[number];

/**
 * A spot reading is what the meter showed at one moment. A day's low and high are what a
 * controller's history or a min/max hygrometer showed for a whole day, saved at noon UTC that day.
 */
export const READING_KINDS = ["spot", "day_low", "day_high"] as const;
export type ReadingKind = (typeof READING_KINDS)[number];

// The same limits as the checks on `readings` in db/schema.ts.
export const MIN_TEMP_C = -20;
export const MAX_TEMP_C = 60;
export const MAX_HUMIDITY = 100;
/** A reservoir's (T20): EC in mS/cm, and pH. */
export const MAX_EC = 20;
export const MAX_PH = 14;
/** In US gallons. */
export const MAX_GALLONS = 5000;
/** For a target (T86). VPD itself is worked out. */
export const MAX_VPD = 10;

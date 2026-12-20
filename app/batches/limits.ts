// Shared by the form (browser) and the server action. No server-only imports.
export const MAX_PLANT_COUNT = 10000;
export const MAX_NOTES_LENGTH = 2000;
// The database refuses more too (events_weight_in_range in db/schema.ts).
export const MAX_WEIGHT_GRAMS = 1_000_000;

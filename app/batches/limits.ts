// Shared by the form (browser) and the server action. No server-only imports.
export const MAX_PLANT_COUNT = 10000;
export const MAX_NOTES_LENGTH = 2000;
// A batch's weight at harvest or dry done, in grams. The database refuses more (events_weight_in_range).
export const MAX_WEIGHT_GRAMS = 100000;
// A height, in cm. The database refuses more (events_height_in_range).
export const MAX_HEIGHT_CM = 600;

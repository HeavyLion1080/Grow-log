// The reasons the app saves on a void when it changes an event by itself, along with a fix or a
// change the grower made (T54). They're stored on every such void, so the timeline tells them
// apart from the grower's own fixes by this text. Never reword one: add the new wording here and
// keep the old, or older voids would be counted as the grower's fixes.

/** A start's first move, taking the start's new date (T44). */
export const WENT_WITH_START = "Date went along with the start.";
/** A move with no date of its own, taking its stage event's new date. */
export const WENT_WITH_STAGE = "Date went along with the stage it was saved on.";
/** A move saved with a harvest, taking the harvest's new date (T154). */
export const WENT_WITH_HARVEST = "Date went along with the harvest it was saved with.";
/** The same move, undone along with its harvest (T154). */
export const UNDONE_WITH_HARVEST = "Undone along with the harvest it was saved with.";
/** The other way round: a harvest taking its move's new date, or undone along with it (T174). */
export const WENT_WITH_MOVE = "Date went along with the move it was saved with.";
export const UNDONE_WITH_MOVE = "Undone along with the move it was saved with.";
/** A guessed start, moved back to fit an earlier event. */
export const MOVED_BACK = "Date moved back to fit an earlier event.";
/** Flips and starts of flowering, after a strain's autoflower checkbox changed (T13e). */
export const STRAIN_NOW_AUTOFLOWER = "The strain was changed to an autoflower.";
export const STRAIN_NO_LONGER_AUTOFLOWER = "The strain is no longer marked as an autoflower.";
/** The same, after the batch was changed to the other kind of strain (T13g). */
export const BATCH_NOW_AUTOFLOWER = "The batch was changed to an autoflower strain.";
export const BATCH_NO_LONGER_AUTOFLOWER = "The batch was changed to a strain that isn't an autoflower.";

/** An archive that marking the pheno male made, voided when it isn't male any more (T124). */
export const NO_LONGER_MALE = "No longer marked as male.";

/**
 * The notes on an archive that marking a pheno male made (T124). It's how the app knows which
 * batches to bring back if the mark was wrong, by the archive's first version, since its notes can be
 * fixed (T171). Never reword it: add new wording and keep this too.
 */
export const MALE_ARCHIVE_NOTE = "Marked as male.";

const APP_REASONS: ReadonlySet<string> = new Set([
  NO_LONGER_MALE,
  WENT_WITH_START,
  WENT_WITH_STAGE,
  WENT_WITH_HARVEST,
  UNDONE_WITH_HARVEST,
  WENT_WITH_MOVE,
  UNDONE_WITH_MOVE,
  MOVED_BACK,
  STRAIN_NOW_AUTOFLOWER,
  STRAIN_NO_LONGER_AUTOFLOWER,
  BATCH_NOW_AUTOFLOWER,
  BATCH_NO_LONGER_AUTOFLOWER,
]);

/** True if the app made this change by itself, so it's not one of the grower's own fixes. */
export function isAppReason(reason: string | null): boolean {
  return reason !== null && APP_REASONS.has(reason);
}

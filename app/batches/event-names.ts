import type { EventType } from "@/db/event-types";

/** What each event is called in the app. */
export const EVENT_NAMES: Record<EventType, string> = {
  sown: "Sown",
  cloned: "Cloned",
  rooted: "Rooted",
  moved: "Moved",
  to_veg: "To veg",
  flipped: "Flipped",
  flowering: "Started flowering",
  harvested: "Harvested",
  frozen: "Fresh frozen",
  dry_done: "Dry done",
  archived: "Archived",
  loss: "Loss",
  note: "Note",
  voided: "Voided",
  split: "Split",
  edited: "Edited",
  herm: "Herm",
  task: "Task",
  height: "Height",
  first_pistils: "First pistils",
  sprouted: "Sprouted",
  // These four say more: see eventTitle in follow-ups.ts.
  rating: "Rating",
  problem: "Problem",
  training: "Training",
  follow_up: "Follow-up",
  // And these: see dryTitle in dry.ts.
  sample_weight: "Sample weight",
  trimmed: "Trimmed weight",
  cured: "Weight after the cure",
  // See smokeTitle in smoke.ts.
  smoke_review: "Smoke review",
  mother_start: "Became a mother",
  // See wateringTitle in watering.ts.
  watered: "Watered",
  // See jarTitle in jars.ts.
  jar: "Jar",
  // And these: see extractTitle in extracts.ts.
  washed: "Washed for hash",
  pressed: "Pressed into rosin",
  // See loadBreedingTexts in app/breeding/breeding-data.ts.
  pollinated: "Pollinated",
  reversed: "Reversed to make pollen",
  pollen_collected: "Pollen collected",
};

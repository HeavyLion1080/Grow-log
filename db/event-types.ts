// Plain constants, safe to import from client components (no Drizzle imports).
export const EVENT_TYPES = [
  "sown",
  "cloned",
  "rooted",
  "moved",
  "to_veg",
  "flipped",
  // Autoflowers only: first pistils seen. Starts flower for them, since they have no flip.
  "flowering",
  "harvested",
  // A harvest that went into the freezer fresh, to be washed for hash (T127). Never dried, so it's put away.
  "frozen",
  "dry_done",
  "archived",
  "loss",
  "note",
  // Marks another event as a mistake. See activeEvents in app/batches/batch-status.ts.
  "voided",
  // All of this batch's plants went into new batches, which point back here (split_event_id).
  "split",
  // A record of what was changed on the batch itself, like its label. The text is in notes.
  // Ignored like "voided", so it never counts as something that happened in the grow.
  "edited",
  // A plant showed male flowers on a female, on this date (T124). Like a note, it never changes the
  // stage, zone, plant count or day counts, and it never archives anything by itself.
  "herm",
  // A one-time task of its run's schedule, done or skipped (T18). Which one is in schedule_task_id and
  // task_name. Like a note, it never changes the stage, zone, plant count or day counts.
  "task",
  // How tall the batch is (T25), in height_cm. This and the two below are like a note too.
  "height",
  // The day most plants showed their first pistils after a flip (T25b). Not "flowering", which starts
  // the flower stage of an autoflower.
  "first_pistils",
  // The day a seed came up (T50). Days still count from when it was sown.
  "sprouted",
  // The four below are like a note too (db/see-and-do.ts).
  // How the batch looks (T26, T116): aspect, and score as a 1 to 10, or a percent for amber.
  "rating",
  // A pest, disease, deficiency or toxicity (T116): which kind in aspect, which one in detail.
  "problem",
  // What was done to the plants (T27), in detail, e.g. "Topping". A ticked task can be one too: then
  // it's a "task" event with a detail.
  "training",
  // Answers a training or problem (follows_event_id). On a training: how it responded in score, or no
  // score if it needs no response. On a problem: dealt with.
  "follow_up",
  // The three below are weights after the harvest, like a note too (app/batches/dry.ts), always with
  // weight_grams. They never change the wet or dry weight.
  // One branch or jar, followed through the dry (T88). Which one is in detail, if it's named.
  "sample_weight",
  // The trimmed flower (T81), with trim_grams and larf_grams. Added up when trimmed over days.
  "trimmed",
  // The flower after the cure (T81). The latest one counts.
  "cured",
  // How the flower smokes (T29), like a note too: the scores in review, who by in reviewer, and what it
  // tastes like in detail. A second one later in the cure is another event.
  "smoke_review",
  // The day a batch became a mother (T63), like a note too. Whether it is one is only its mother tag.
  "mother_start",
  // Watered or fed by hand (T117), like a note too. What it was is in the waterings row it points to
  // (watering_id), shared by every batch watered together.
  "watered",
  // A jar or bag in the cure (T314), like a note too: what was done in aspect, its name in detail (none
  // means every jar), its humidity in meter_reading, and what went in it in weight_grams.
  "jar",
  // The two below are like a note too (T126, app/batches/extracts.ts): what went in is in weight_grams and
  // aspect, and what came out in out_grams, which can be added later. Washed makes hash, pressed rosin.
  "washed",
  "pressed",
  // The three below are like a note too (T118, T119, app/breeding).
  // Pollen went on this batch. The father is in its row in crosses.
  "pollinated",
  // A female made to grow pollen on purpose, e.g. with STS. She stays female, and it's never a herm.
  "reversed",
  // Pollen taken from this batch. How much and where it's kept is in its row in pollen.
  "pollen_collected",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

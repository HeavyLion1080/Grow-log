import type { EventType } from "@/db/event-types";
import { isAfterHarvest, isDryWeight } from "./dry";
import { followable } from "./follow-ups";
import { isWeightType } from "./weights";

// What "Fix a mistake" can do with each event. Shared by the form (browser) and its tests.

export type Fix = "date" | "zone" | "weight" | "height" | "details" | "text" | "tags" | "add" | "void";

/** The blockers `loadBatches` works out for each event. Undefined ones don't reach the browser. */
export type FixChoice = {
  type: EventType;
  detail?: string | null;
  /** Follow-ups only: what it answers. */
  follows?: "training" | "problem";
  voidBlocker?: string;
  dateFixBlocker?: string;
  zoneFixBlocker?: string;
  weightFixBlocker?: string;
  textFixBlocker?: string;
};

/**
 * Why the event can't be fixed this way, or undefined if it can. Each field is read as it is: a
 * field that was undefined on the server is missing in the browser, and missing means allowed.
 */
export function fixBlocker(fix: Fix, e: FixChoice): string | undefined {
  switch (fix) {
    case "date":
      return e.dateFixBlocker;
    case "zone":
      return e.zoneFixBlocker;
    case "weight":
      // fixWeight voids it and logs it again, so it's like voiding, except on an archived batch (T162).
      return isWeightType(e.type) ? e.weightFixBlocker : isDryWeight(e.type) ? "For this weight, pick Wrong choice or number." : "Only a harvest or dry done has a weight.";
    case "height":
      // Changes nothing but the height, so like the text, also on an archived batch.
      return e.type === "height" ? e.textFixBlocker : "Only a height can be changed this way.";
    case "details":
      // A rating, which pest, what training, or a response. Like the text, also on an archived batch.
      if (e.follows === "problem") return "This only says it cleared up. If it wasn't, pick Didn't happen.";
      // How dry done was judged, the weights after the harvest and smoke reviews too (T89, T88, T81, T29).
      return e.type === "rating" || e.follows || followable(e) || e.type === "dry_done" || isAfterHarvest(e.type)
        ? e.textFixBlocker
        : "This event has no choice or number to change.";
    case "text":
    case "add":
      // Any event's notes, except a split's or an archive's (T163). Adding to them too (T172).
      return e.textFixBlocker;
    case "tags":
      // Changes nothing but the tags, so like the text, also on an archived batch.
      return e.type === "note" ? e.textFixBlocker : "Only a note has tags.";
    case "void":
      return e.voidBlocker;
  }
}

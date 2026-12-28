import { isExtract } from "./extracts";
import type { EventType } from "@/db/event-types";
import { isHarvest, isStart } from "./batch-status";
import { isAfterHarvest, isDryWeight } from "./dry";
import { followable } from "./follow-ups";
import { isWeightType } from "./weights";

// What "Fix a mistake" can do with each event. Shared by the form (browser) and its tests.

export type Fix = "date" | "kind" | "zone" | "weight" | "height" | "details" | "text" | "tags" | "add" | "void";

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
};

/**
 * Why the event can't be fixed this way, or undefined if it can. Each field is read as it is: a
 * field that was undefined on the server is missing in the browser, and missing means allowed.
 */
export function fixBlocker(fix: Fix, e: FixChoice): string | undefined {
  switch (fix) {
    case "date":
      return e.dateFixBlocker;
    case "kind":
      // Sown or cloned (T222). Archived batches are fixed after unarchiving, like the date.
      // What a harvest was for too (T127).
      return isStart(e.type) || isHarvest(e.type) ? e.dateFixBlocker : "Only how the batch started, or what a harvest was for, can be changed this way.";
    case "zone":
      return e.zoneFixBlocker;
    case "weight":
      // fixWeight voids it and logs it again, so it's like voiding, except on an archived batch (T162).
      return isWeightType(e.type) ? e.weightFixBlocker : isDryWeight(e.type) || e.type === "jar" || isExtract(e.type) ? "For this weight, pick Wrong choice or number." : "Only a harvest or dry done has a weight.";
    case "height":
      // Changes nothing but the height, so like the text, also on an archived batch.
      return e.type === "height" ? undefined : "Only a height can be changed this way.";
    case "details":
      // A rating, which pest, what training, or a response. Like the text, also on an archived batch.
      if (e.follows === "problem") return "This only says it cleared up. If it wasn't, pick Didn't happen.";
      // How dry done was judged, the weights after the harvest, smoke reviews and jars too (T89, T88, T81, T29, T314).
      // What a watering was, too (T283).
      return e.type === "watered" || e.type === "rating" || e.follows || (followable(e) && e.type !== "herm") || e.type === "dry_done" || isAfterHarvest(e.type) || isExtract(e.type)
        ? undefined
        : "This event has no choice or number to change.";
    case "text":
    case "add":
      // Any event's notes (T163), a split's and an archive's too (T171). Adding to them too (T172).
      return undefined;
    case "tags":
      // Changes nothing but the tags, so like the text, also on an archived batch.
      return e.type === "note" ? undefined : "Only a note has tags.";
    case "void":
      return e.voidBlocker;
  }
}

import type { EventType } from "@/db/event-types";
import { isWeightType } from "./weights";

// What "Fix a mistake" can do with each event. Shared by the form (browser) and its tests.

export type Fix = "date" | "zone" | "weight" | "text" | "void";

/** The blockers `loadBatches` works out for each event. Undefined ones don't reach the browser. */
export type FixChoice = {
  type: EventType;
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
    case "zone":
      return e.zoneFixBlocker;
    case "weight":
      // fixWeight voids it and logs it again, so it's like voiding, except on an archived batch (T162).
      return isWeightType(e.type) ? e.weightFixBlocker : "Only a harvest or dry done has a weight.";
    case "text":
      // Like voiding: fixNoteText voids it and logs it again (T58).
      return e.type === "note" ? e.voidBlocker : "Only a note's text can be changed.";
    case "void":
      return e.voidBlocker;
  }
}

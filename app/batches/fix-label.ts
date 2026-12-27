import { WEIGHED_AS_NAMES } from "../../db/weighed-as";
import { EVENT_NAMES } from "./event-names";
import { formatDay } from "./format-day";
import { formatHeight } from "./growth";
import type { TimelineItem } from "./timeline";
import { formatGrams } from "./weights";

export type FixLabel = {
  text: string;
  /** The date it was changed to is a guess. */
  isEstimated?: boolean;
};

/**
 * What a fix changed an event to (T52), e.g. "Date changed to Dec 3, 2026". Undefined if it wasn't
 * fixed. Only for the browser, since which day it was follows the device.
 */
export function fixLabel({ type, occurredAt, isEstimated, voided }: TimelineItem): FixLabel | undefined {
  if (!voided) return undefined;
  const { fix, replacement: to } = voided;
  if (fix === "mistake" || !to) return { text: "Marked as a mistake" };
  if (fix === "type") return { text: `Changed to ${EVENT_NAMES[to.type]}` };
  if (fix === "zone") return { text: to.zoneName ? `Zone changed to ${to.zoneName}` : "Zone changed" };
  // The new text is on the event that replaced it, right on the timeline.
  if (fix === "text" && voided.isAddedTo) {
    return { text: type === "note" ? "Text added to" : "Notes added to" };
  }
  if (fix === "text") return { text: type === "note" ? "Text changed" : "Notes changed" };
  if (fix === "tags") {
    return { text: to.tags?.length ? `Tags changed to ${to.tags.join(", ")}` : "Tags taken off" };
  }
  if (fix === "weight") {
    if (to.weightGrams === null) return { text: "Weight removed" };
    // A comma, since the weight already has its ounces in brackets (T83).
    const how = to.weighedAs ? `, ${WEIGHED_AS_NAMES[to.weighedAs].toLowerCase()}` : "";
    return { text: `Weight changed to ${formatGrams(to.weightGrams)}${how}` };
  }
  if (fix === "details" && to.type === "dry_done") {
    return { text: to.judged ? `Judged by changed to: ${to.judged}` : "How it was judged taken off" };
  }
  if (fix === "details") return { text: `Changed to ${to.title ?? EVENT_NAMES[to.type]}` };
  if (fix === "height" && to.heightCm != null) {
    return { text: `Height changed to ${formatHeight(to.heightCm)}` };
  }
  const day = formatDay(to.occurredAt);
  if (day !== formatDay(occurredAt)) {
    return { text: `Date changed to ${day}`, isEstimated: to.isEstimated };
  }
  // The same day again: only how sure it is changed, or where it goes among that day's events.
  if (isEstimated && !to.isEstimated) return { text: "Date confirmed" };
  if (!isEstimated && to.isEstimated) return { text: "Date changed to a guess" };
  return { text: "Logged again on the same day" };
}

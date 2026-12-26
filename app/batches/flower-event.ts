import type { EventType } from "@/db/event-types";
import { STRAIN_NO_LONGER_AUTOFLOWER, STRAIN_NOW_AUTOFLOWER } from "./app-reasons";

/** The event that starts flower: autoflowers start by themselves, the rest when they're flipped. */
export function flowerStep(isAutoflower: boolean): "flowering" | "flipped" {
  return isAutoflower ? "flowering" : "flipped";
}

/** Why a batch form can't be saved if its strain changed after it was opened. */
export function strainChangedError(isAutoflower: boolean): string {
  return isAutoflower
    ? "Nothing was saved. This strain was just changed to an autoflower, so enter the day it started flowering instead of the flip."
    : "Nothing was saved. This strain is no longer marked as an autoflower, so enter the day it was flipped to 12/12.";
}

/**
 * The flower events to log again as the other kind, after a strain's autoflower checkbox changed.
 * `active` is every event on one batch that still counts. Date, notes and "estimated" tag stay.
 * Keeps createdAt too: events on the same day often have the exact same time, so a flip would end
 * up after that day's harvest and put the batch back in flower.
 * `reason` is why, if it's not that the strain itself changed.
 */
export function changeFlowerEvents<T extends { type: EventType }>(
  active: T[],
  isAutoflower: boolean,
  reason = isAutoflower ? STRAIN_NOW_AUTOFLOWER : STRAIN_NO_LONGER_AUTOFLOWER,
) {
  return active
    .filter((e) => e.type === flowerStep(!isAutoflower))
    .map((e) => ({ ...e, type: flowerStep(isAutoflower), reason, keepsCreatedAt: true }));
}

/** What to ask before a strain's flower events change. Counts are of batches that have one. */
export function flowerWarning(
  isAutoflower: boolean,
  { count, archived, split }: { count: number; archived: number; split: number },
): string {
  const have = `${count} ${count === 1 ? "batch has" : "batches have"}`;
  const text = [
    isAutoflower
      ? `${have} a flip logged. It will change to "Started flowering" on the same date, so the flower days stay the same. If that isn't the day most plants showed their first pistils, fix the date afterwards with "Fix a mistake".`
      : `${have} "Started flowering" logged. It will change to a flip on the same date, so the flower days stay the same. If that isn't the day you switched to 12/12, fix the date afterwards with "Fix a mistake".`,
  ];
  if (archived > 0) {
    text.push(
      `${archived} ${archived === 1 ? "is" : "are"} archived, so unarchive ${archived === 1 ? "it" : "them"} first if a date needs fixing.`,
    );
  }
  if (split > 0) {
    text.push(`${split} ${split === 1 ? "was" : "were"} split, so the batches made from ${split === 1 ? "it" : "them"} change too.`);
  }
  return text.join(" ");
}

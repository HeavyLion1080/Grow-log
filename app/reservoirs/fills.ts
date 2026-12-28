import type { FillKind } from "../../db/recipe-units";
import { daysBetween } from "../batches/day-counter";
import { gallonsText, type Water } from "./reservoirs";

// Reservoir fills (T23). Plain functions, safe for client components.

export type Fill = {
  id: string;
  reservoirId: string;
  filledAt: Date;
  kind: FillKind;
  gallons: number | null;
  recipeId: string | null;
  notes: string | null;
  /** pH up or down that went in (T282). */
  phAdjuster: "up" | "down" | null;
  phMl: number | null;
  /** After mixing, unless it wasn't measured or that reading was removed. */
  water: (Water & { readingId: string }) | null;
};

/** The last time it was filled new, and the top-ups since, newest first. A top-up never counts as the last fill. */
export function lastFill(fills: Fill[]): { fill?: Fill; topUps: Fill[] } {
  // Two at the same time stay in the order they were given: the newest saved first.
  const newest = [...fills].sort((a, b) => b.filledAt.getTime() - a.filledAt.getTime());
  const at = newest.findIndex((f) => f.kind === "fill");
  return at < 0 ? { topUps: newest } : { fill: newest[at], topUps: newest.slice(0, at) };
}

/** "today", "1 day ago", "7 days ago" */
export function agoText(day: string, today: string): string {
  const days = daysBetween(day, today);
  return days <= 0 ? "today" : `${days} ${days === 1 ? "day" : "days"} ago`;
}

/** "50 gallons · Bloom" */
export const mixText = (fill: Pick<Fill, "gallons">, recipe: string | undefined) =>
  [fill.gallons !== null && gallonsText(fill.gallons), recipe].filter(Boolean).join(" · ");

/** "30 ml pH down" */
export const adjustedText = ({ phAdjuster, phMl }: Pick<Fill, "phAdjuster" | "phMl">) => (phAdjuster ? `${phMl!.toLocaleString("en-US")} ml pH ${phAdjuster}` : undefined);

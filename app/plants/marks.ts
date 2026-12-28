import { formatHeight } from "../batches/growth";

// How one plant can differ from the rest of its batch (T113). The database has the same list (plant_marks_what).

export const MARKS = {
  height: { name: "Height", more: "Taller", less: "Shorter" },
  vigor: { name: "Vigor", more: "Stronger", less: "Weaker" },
  smell: { name: "Smell", more: "Stronger smell", less: "Weaker smell" },
  frost: { name: "Frost", more: "Frostier", less: "Less frosty" },
  ripeness: { name: "Ripeness", more: "Riper", less: "Less ripe" },
  other: { name: "Something else", more: "", less: "" },
} as const;
export type MarkKind = keyof typeof MARKS;
export const isMarkKind = (value: unknown): value is MarkKind => typeof value === "string" && Object.hasOwn(MARKS, value);

export type PlantMark = { id: string; what: MarkKind; isMore: boolean | null; heightCm: number | null; notes: string | null; seenAt: Date };

/** A mark in words, e.g. "Shorter than the rest (24 in)". */
export function markText({ what, isMore, heightCm }: Pick<PlantMark, "what" | "isMore" | "heightCm">): string {
  if (what === "other") return "Different from the rest";
  const { more, less } = MARKS[what];
  return `${isMore ? more : less} than the rest${heightCm === null ? "" : ` (${formatHeight(heightCm)})`}`;
}

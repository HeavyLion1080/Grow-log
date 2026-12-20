// Plain constants, safe to import from client components (no Drizzle imports).
/** What was on the scale at harvest. Wet weights only compare if it was the same thing. */
export const WEIGHED_AS = [
  "whole_plant",
  "fan_leaves_off",
  "trimmed_on_stems",
  "buds_only",
] as const;
export type WeighedAs = (typeof WEIGHED_AS)[number];

export const WEIGHED_AS_LABELS: Record<WeighedAs, string> = {
  whole_plant: "Whole plant",
  fan_leaves_off: "Fan leaves off",
  trimmed_on_stems: "Trimmed, on stems",
  buds_only: "Buds only",
};

export function isWeighedAs(value: unknown): value is WeighedAs {
  return WEIGHED_AS.some((w) => w === value);
}

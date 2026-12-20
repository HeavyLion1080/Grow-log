// Plain constants, safe to import from client components (no Drizzle imports).
// How a wet weight was taken (T28). Saved on a weighed harvest only, so a big drop from wet to dry
// weight can be explained by how the plant went on the scale.
export const WEIGHED_AS = ["whole_plant", "fan_leaves_off", "trimmed_on_stems", "buds_only"] as const;
export type WeighedAs = (typeof WEIGHED_AS)[number];

export const WEIGHED_AS_NAMES: Record<WeighedAs, string> = {
  whole_plant: "Whole plant",
  fan_leaves_off: "Fan leaves off",
  trimmed_on_stems: "Trimmed, on stems",
  buds_only: "Buds only",
};

/** What the weighing forms start on. T80 makes it the grower's own default. */
export const DEFAULT_WEIGHED_AS: WeighedAs = "whole_plant";

export function isWeighedAs(value: unknown): value is WeighedAs {
  return WEIGHED_AS.some((w) => w === value);
}

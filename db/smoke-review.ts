// What a smoke review rates (T29), each 1 to 10 and each optional. Plain constants, safe to import from
// client components (no Drizzle imports). The database checks the same names and limits.

/** The bud before it's broken up. */
export const WHOLE_BUD = ["structure", "look", "bud_smell"] as const;
/** Broken up and smoked, which can be a different thing. */
export const BROKEN_UP = ["broken_smell", "taste", "smoothness", "ash", "potency"] as const;
export const SMOKE_ASPECTS = [...WHOLE_BUD, ...BROKEN_UP] as const;
export type SmokeAspect = (typeof SMOKE_ASPECTS)[number];
export type SmokeScores = Partial<Record<SmokeAspect, number>>;

/** Said apart from "Terps", which rates the living plant (T116). */
export const SMOKE_NAMES: Record<SmokeAspect, string> = {
  structure: "Structure",
  look: "Look",
  bud_smell: "Terps, whole bud",
  broken_smell: "Terps, broken up",
  taste: "Taste strength",
  smoothness: "Smoothness",
  ash: "Ash",
  potency: "Potency",
};

/** Always so that a high number is good. */
export const SMOKE_HINTS: Record<SmokeAspect, string> = {
  structure: "10 is dense and well formed",
  look: "10 looks the best",
  bud_smell: "10 smells the strongest",
  broken_smell: "10 smells the strongest",
  taste: "10 tastes the strongest",
  smoothness: "10 is smooth, 1 is harsh",
  ash: "10 burns even and light",
  potency: "10 is the strongest",
};

export const MAX_REVIEWER = 40;

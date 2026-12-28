// What a grower decided about a pheno (T71, T72). Plain constants, safe to import from client
// components (no Drizzle imports). The database checks the same decisions.
export const DECISIONS = ["keeper", "candidate", "dropped", "undecided"] as const;
export type Decision = (typeof DECISIONS)[number];

export const DECISION_NAMES: Record<Decision, string> = {
  keeper: "Keeper",
  candidate: "Candidate",
  dropped: "Dropped",
  undecided: "Undecided",
};

/** Why, to pick from. Anything else can be typed. */
export const KEEP_REASONS = ["Yield", "Terps", "Frost", "Smoke", "Vigor", "Structure", "Easy to grow", "Finishes fast"] as const;
export const DROP_REASONS = ["Low yield", "Weak terps", "Low frost", "Harsh smoke", "Hermed", "Weak growth", "Pests or mold", "Too stretchy", "Hard to clone", "Takes too long", "Have a better one"] as const;

/** The same limit as the check on pheno_decisions. */
export const MAX_REASON = 60;

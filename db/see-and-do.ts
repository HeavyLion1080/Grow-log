// What a grower sees and does on a batch (T116, T26, T27). Plain constants, safe to import from
// client components (no Drizzle imports). The database checks the same aspects and limits.

/** What a "rating" is about. 1 to 10, except amber, which is a percent. */
export const RATING_ASPECTS = ["vigor", "leafiness", "frost", "terps", "amber"] as const;
/** What kind of "problem" it is. */
export const PROBLEM_ASPECTS = ["pest", "disease", "deficiency", "toxicity"] as const;
export type RatingAspect = (typeof RATING_ASPECTS)[number];
export type ProblemAspect = (typeof PROBLEM_ASPECTS)[number];
/** How a dry done was judged (T89), and "more" on a trimmed weight with more to come (T81). */
export type JudgedBy = "stem_snap" | "feel" | "water_activity" | "moisture_meter";
export type Aspect = RatingAspect | ProblemAspect | JudgedBy | "more";

export const JUDGED_BY: Record<JudgedBy, string> = {
  stem_snap: "Stem snap",
  feel: "By feel",
  water_activity: "Water activity",
  moisture_meter: "Moisture meter",
};

export const ASPECT_NAMES: Record<Aspect, string> = {
  ...JUDGED_BY,
  more: "More to trim later",
  vigor: "Vigor",
  leafiness: "Leafiness",
  frost: "Frost",
  terps: "Terps",
  amber: "Amber trichomes",
  pest: "Pest",
  disease: "Disease",
  deficiency: "Deficiency",
  toxicity: "Toxicity",
};

const NUTRIENTS = ["Nitrogen", "Phosphorus", "Potassium", "Calcium", "Magnesium", "Sulfur", "Iron", "Manganese", "Zinc", "Boron"];

/** What each kind can be picked from. Anything else can be typed. */
export const PROBLEM_CHOICES: Record<ProblemAspect, readonly string[]> = {
  pest: ["Thrips", "Spider mites", "Russet mites", "Broad mites", "Aphids", "Root aphids", "Whiteflies", "Fungus gnats", "Caterpillars"],
  disease: ["Powdery mildew", "Bud rot", "Root rot", "Leaf septoria", "Fusarium", "Hop latent viroid"],
  deficiency: [...NUTRIENTS, "Not sure which"],
  toxicity: ["Nutrient burn", ...NUTRIENTS, "Not sure which"],
};
export const TRAINING_CHOICES = ["Topping", "FIM", "LST", "Supercropping", "Defoliation", "Lollipopping", "Trellis / SCROG", "Mainlining"] as const;

/** The same limit as the checks on events and schedule_tasks. */
export const MAX_DETAIL = 60;

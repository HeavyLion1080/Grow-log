// What a grower sees and does on a batch (T116, T26, T27). Plain constants, safe to import from
// client components (no Drizzle imports). The database checks the same aspects and limits.

/** What a "rating" is about. 1 to 10, except amber: the trichomes, in percent (T306). */
export const RATING_ASPECTS = ["vigor", "nodes", "branching", "leafiness", "frost", "density", "stacking", "terps", "amber"] as const;
/** What a plant doesn't have before flower. */
export const FLOWER_ASPECTS: readonly string[] = ["frost", "density", "stacking", "amber"];
/** What kind of "problem" it is. */
export const PROBLEM_ASPECTS = ["pest", "disease", "deficiency", "toxicity"] as const;
export type RatingAspect = (typeof RATING_ASPECTS)[number];
/** Every rating with a 1 to 10. */
export type ScoreAspect = Exclude<RatingAspect, "amber">;
/** What a 1, a 5 and a 10 is, so a score means the same on the first plant and the fortieth (T306). */
export const SCORE_WORDS: Record<ScoreAspect, { how?: string; 1: string; 5: string; 10: string }> = {
  vigor: { how: "Next to others of its age", 1: "barely grows, thin stem", 5: "steady, keeps up with the rest", 10: "grows the fastest, thick stem, healthy leaves" },
  nodes: { how: "The gap between nodes on the main stem. Tighter isn't always better", 1: "4 inches or more, stretchy", 5: "about 2 inches", 10: "1 inch or less, stacked tight" },
  branching: { how: "Without topping, if you can", 1: "one main stem, hardly any side branches", 5: "side branches that stay below the top", 10: "strong side branches that catch up with the top by themselves" },
  leafiness: { how: "In flower, on the buds", 1: "hardly any sugar leaf", 5: "a normal trim", 10: "more leaf than bud" },
  frost: { 1: "hardly any", 5: "frosty on the buds", 10: "white all over, also the sugar leaves" },
  density: { how: "Squeeze a bud gently", 1: "airy or foxtailing", 5: "gives and springs back", 10: "rock hard" },
  stacking: { 1: "small separate nugs", 5: "nugs that nearly touch", 10: "one solid cola" },
  terps: { how: "How strong it smells", 1: "nothing until you rub it", 5: "you smell it up close", 10: "you smell it from a step away" },
};
/** How long one of a grower's own words can be. */
export const MAX_SCORE_WORDS = 80;
export const SCORE_STEPS = [1, 5, 10] as const;
/** The words a grower changed in Settings. */
export type OwnScoreWords = Partial<Record<ScoreAspect, Partial<Record<(typeof SCORE_STEPS)[number], string>>>>;
export const SCORE_ASPECTS = Object.keys(SCORE_WORDS) as ScoreAspect[];
export const withOwnWords = (own: OwnScoreWords) =>
  Object.fromEntries(SCORE_ASPECTS.map((a) => [a, { ...SCORE_WORDS[a], ...own[a] }])) as typeof SCORE_WORDS;
/** How bad a problem is (T252), saved as its score. */
export const SEVERITY = { 1: "a little", 2: "some", 3: "a lot" } as const;
/** Where on the plant a problem is. */
export const PLANT_PARTS = {
  whole: "whole plant", top: "top leaves", lower: "lower leaves", under: "under the leaves", buds: "buds", stem: "stem or branches", roots: "roots or medium",
} as const;
export type PlantPart = keyof typeof PLANT_PARTS;
export type ProblemAspect = (typeof PROBLEM_ASPECTS)[number];
/** How a dry done was judged (T89), and "more" on a trimmed weight with more to come (T81). */
export type JudgedBy = "stem_snap" | "feel" | "water_activity" | "moisture_meter";
export type Aspect = RatingAspect | ProblemAspect | JudgedBy | JarAction | ExtractFrom | "more";

/** What a wash and a press are made from (T126). */
export const EXTRACT_FROM: Record<"washed" | "pressed", Partial<Record<ExtractFrom, string>>> = {
  washed: { fresh_frozen: "Fresh frozen", dried: "Dried" },
  pressed: { hash: "Hash", flower: "Flower" },
};
export type ExtractFrom = "fresh_frozen" | "dried" | "hash" | "flower";

/** What was done with a jar in the cure (T314). */
export const JAR_ACTIONS = { opened: "Opened (burped)", checked: "Only checked the humidity", filled: "Filled", emptied: "Emptied" } as const;
export type JarAction = keyof typeof JAR_ACTIONS;

export const JUDGED_BY: Record<JudgedBy, string> = {
  stem_snap: "Stem snap",
  feel: "By feel",
  water_activity: "Water activity",
  moisture_meter: "Moisture meter",
};

export const ASPECT_NAMES: Record<Aspect, string> = {
  ...JUDGED_BY,
  ...JAR_ACTIONS,
  more: "More to trim later",
  fresh_frozen: "Fresh frozen",
  dried: "Dried",
  hash: "Hash",
  flower: "Flower",
  vigor: "Vigor",
  nodes: "Node spacing",
  branching: "Branching",
  leafiness: "Leafiness",
  frost: "Frost",
  density: "Density",
  stacking: "Stacking",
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

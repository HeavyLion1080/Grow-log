// What a smoke review says (T29, T313). Plain constants, safe to import from client components (no
// Drizzle imports). The database checks the same names and limits (events_review_fits_type).

/** Each 1 to 10, and always so that a high number is good. Said apart from "Terps", which rates the living plant (T116). */
const SCORES = {
  structure: ["Structure", "10 is dense and well formed"],
  // Only on reviews from before T313, which split it into frost and color.
  look: ["Look", "10 looks the best"],
  frost: ["Frost", "10 is white all over"],
  color: ["Color", "10 looks the best"],
  bud_smell: ["Smell, whole bud", "10 smells the strongest"],
  sticky: ["Stickiness", "10 sticks to your fingers"],
  broken_smell: ["Smell, broken up", "10 smells the strongest"],
  taste: ["Taste strength", "10 tastes the strongest"],
  smoothness: ["Smoothness", "10 is smooth, 1 is harsh"],
  aftertaste: ["Aftertaste strength", "10 is the strongest"],
  ash: ["How it burns", "10 burns even and light"],
  potency: ["Potency", "10 is the strongest"],
  again: ["Would you smoke it again?", "10 is any time, 1 is never"],
} as const;
export type SmokeAspect = keyof typeof SCORES;
export const SMOKE_ASPECTS = Object.keys(SCORES) as SmokeAspect[];
const column = (i: 0 | 1) => Object.fromEntries(SMOKE_ASPECTS.map((a) => [a, SCORES[a][i]])) as Record<SmokeAspect, string>;
export const SMOKE_NAMES = column(0);
export const SMOKE_HINTS = column(1);

/** What's picked from a list instead of scored. */
export const SMOKE_PICKS = {
  breaks: { name: "How it breaks up", choices: { dust: "Turns to dust", nice: "Breaks up nice", leather: "Shreds like leather", wet: "Still wet" } },
  off_smells: { name: "Off smells", isSeveral: true, choices: { hay: "Hay", ammonia: "Ammonia", musty: "Musty", none: "None" } },
  harsh_where: { name: "Where it's harsh", isSeveral: true, choices: { nose: "Nose", throat: "Throat", chest: "Chest" } },
  method: { name: "How it was smoked", choices: { joint: "Joint", bong: "Bong", pipe: "Pipe", vape: "Vape" } },
  high: { name: "What kind of high", isSeveral: true, choices: { head: "Head", body: "Body", energetic: "Energetic", sleepy: "Sleepy" } },
  onset: { name: "How fast it comes on", choices: { right_away: "Right away", minutes: "In a few minutes", creeps: "Creeps up" } },
  lasts: { name: "How long it lasts", choices: { short: "Under an hour", medium: "1 to 2 hours", long: "Over 2 hours" } },
  when: { name: "When", isSeveral: true, choices: { first: "First smoke of the day" } },
  bad: { name: "Anything bad", isSeveral: true, choices: { anxious: "Anxious", headache: "Headache", heart: "Racing heart", dizzy: "Dizzy" } },
} satisfies Record<string, { name: string; isSeveral?: true; choices: Record<string, string> }>;
export type SmokePick = keyof typeof SMOKE_PICKS;
/** The picks, and what the aftertaste is like in words. What it tastes like is the event's `detail`. */
export type SmokeMore = Partial<Record<SmokePick, string | string[]>> & { aftertaste_like?: string };
/** One JSON value on the event, so whatever copies a review copies all of it. */
export type SmokeScores = Partial<Record<SmokeAspect, number>> & { more?: SmokeMore };

export type SmokeItem = SmokeAspect | SmokePick | "detail" | "aftertaste_like";
/** In the order it happens. `quick` is always there, the rest is behind "More". */
export const SMOKE_PARTS: { title: string; quick: SmokeItem[]; more: SmokeItem[] }[] = [
  { title: "First look", quick: ["structure", "look", "frost", "bud_smell"], more: ["color"] },
  { title: "Breaking it up", quick: ["breaks", "off_smells"], more: ["sticky", "broken_smell"] },
  { title: "Smoking it", quick: ["taste", "detail", "smoothness"], more: ["harsh_where", "aftertaste", "aftertaste_like", "ash", "method"] },
  { title: "The high", quick: ["potency", "high", "again"], more: ["onset", "lasts", "when", "bad"] },
];

export const MAX_REVIEWER = 40;

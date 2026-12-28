import { ASPECT_NAMES, FLOWER_ASPECTS, RATING_ASPECTS, type RatingAspect } from "../../db/see-and-do";
import type { Stage } from "../batches/batch-status";
import { dayNumber } from "../batches/day-counter";
import { dayIn } from "../batches/event-time";
import { readFixedDetails, readSeen } from "../batches/follow-ups";

// Scoring a hunt's plants one after another (T307). Plain functions, so they're tested without a browser.

export type SavedScore = {
  id: string;
  /** The batch it was logged on: after a split that's the original. */
  batchId: string;
  aspect: RatingAspect;
  score: number;
  cloudyPercent: number | null;
  detail: string | null;
};

export type ScorePlant = {
  id: string;
  name: string;
  label: string;
  zoneId?: string;
  stage?: Stage;
  stageStartedAt?: Date;
  hasFlowered: boolean;
  /** Every rating that counts, oldest first. */
  ratings: (SavedScore & { occurredAt: Date; createdAt: Date })[];
};

type Clock = { day: string; timeZone: string };

/** The boxes of a score, by the names readSeen knows. */
export const BOXES: Record<RatingAspect, readonly Box[]> = {
  vigor: ["vigor"],
  nodes: ["nodes"],
  branching: ["branching"],
  leafiness: ["leafiness"],
  frost: ["frost"],
  density: ["density"],
  stacking: ["stacking"],
  terps: ["terps", "smell"],
  amber: ["clear", "cloudy", "amber"],
};
export type Box = RatingAspect | "smell" | "clear" | "cloudy" | "notes";
export type Typed = Partial<Record<Box, string>>;

/** What's typed for a plant and not saved yet. Kept on the device, so it has to survive JSON. */
export type Draft = {
  typed: Typed;
  /** The scores it already had that day when they were typed over: those are fixed, the rest are new. */
  fixes: Partial<Record<RatingAspect, SavedScore>>;
  /** What was sent and got no answer. Only this can be sent again, so it never saves twice. */
  sent?: [string, string][];
  error?: string;
  /** Asks first: the plant's guessed start would move back. */
  warning?: { key: string; day: string };
};

/** What a score is called here. The amber one is all three trichomes. */
export const scoreName = (aspect: RatingAspect) => (aspect === "amber" ? "Trichomes" : ASPECT_NAMES[aspect]);

/** From this day of veg on a plant shows how it branches. */
const BRANCHING_DAY = 15;
/** How a plant is built. It hardly changes from week to week, so a hunt asks it once in veg. */
export const BUILD: readonly RatingAspect[] = ["nodes", "branching"];

/** The scores that say something at this point: its build once it has grown a while in veg, buds from flower week 4, and leafiness once they fill out. Trichomes need a loupe, so those are only picked. */
export function startingScores(plant: Pick<ScorePlant, "stage" | "stageStartedAt">, { day, timeZone }: Clock): RatingAspect[] {
  if (plant.stage === "Veg") {
    const vegDay = plant.stageStartedAt && dayNumber(plant.stageStartedAt, { today: day, timeZone });
    return vegDay === undefined || vegDay >= BRANCHING_DAY ? ["vigor", ...BUILD] : ["vigor"];
  }
  if (plant.stage !== "Flower") return ["vigor"];
  // With no start date the week isn't known, so it asks what most of flower does.
  const flowerDay = plant.stageStartedAt ? dayNumber(plant.stageStartedAt, { today: day, timeZone }) : 22;
  if (flowerDay < 22) return ["vigor"];
  const buds: RatingAspect[] = ["frost", "density", "stacking", "terps"];
  return flowerDay < 36 ? buds : ["leafiness", ...buds];
}

/** What to ask about a plant: the picked scores, or what fits its stage, without what it can't have yet. */
export function askedOf(plant: ScorePlant, picked: readonly RatingAspect[] | undefined, clock: Clock): RatingAspect[] {
  const wanted = picked ?? startingScores(plant, clock);
  return RATING_ASPECTS.filter((a) => wanted.includes(a) && (plant.hasFlowered || !FLOWER_ASPECTS.includes(a)));
}

const ratingsOn = (plant: ScorePlant, { day, timeZone }: Clock) =>
  plant.ratings.filter((r) => dayIn(timeZone, r.occurredAt) === day);

/** The plant's scores on that day. Two phones can both have given one, so the last one counts. */
export function scoresOn(plant: ScorePlant, clock: Clock): Map<RatingAspect, SavedScore> {
  return new Map(ratingsOn(plant, clock).map((r) => [r.aspect, r]));
}

const valueText = (r: SavedScore) =>
  r.aspect !== "amber"
    ? String(r.score)
    : r.cloudyPercent === null
      ? `${r.score}% amber`
      : `${100 - r.cloudyPercent - r.score}/${r.cloudyPercent}/${r.score}`;

/** "Frost 7", "Frost 7 and 8" from two phones, or "Trichomes 10/75/15". Undefined if it has none. */
export function savedText(plant: ScorePlant, aspect: RatingAspect, clock: Clock): string | undefined {
  const values = ratingsOn(plant, clock).filter((r) => r.aspect === aspect).map(valueText);
  return values.length > 0 ? `${scoreName(aspect)} ${values.join(" and ")}` : undefined;
}

/** A plant is scored once it has one of the scores it's asked about. */
export const isScored = (plant: ScorePlant, asked: readonly RatingAspect[], clock: Clock) =>
  ratingsOn(plant, clock).some((r) => asked.includes(r.aspect));

/** The first plants scored that day, in the order they were, to score again at the end. */
export function firstScored(plants: ScorePlant[], clock: Clock, count = 5): string[] {
  const first = plants.flatMap((plant) => {
    const [rating] = ratingsOn(plant, clock);
    return rating ? [{ id: plant.id, rating }] : [];
  });
  return first
    .sort(
      (a, b) =>
        a.rating.occurredAt.getTime() - b.rating.occurredAt.getTime() ||
        a.rating.createdAt.getTime() - b.rating.createdAt.getTime(),
    )
    .slice(0, count)
    .map((f) => f.id);
}

/** The scores with something typed. */
export const typedScores = (draft: Draft | undefined): RatingAspect[] =>
  RATING_ASPECTS.filter((a) => BOXES[a].some((box) => draft?.typed[box]?.trim()));

export const isEmpty = (draft: Draft) => !Object.values(draft.typed).some((text) => text?.trim());

/** What a changed score sends: an emptied box means "leave it", so the smell stays with the number. */
export function fixBoxes(draft: Draft, was: SavedScore): Typed {
  if (was.aspect === "terps") {
    return {
      terps: draft.typed.terps || String(was.score),
      smell: draft.typed.smell?.trim() || (was.detail ?? ""),
    };
  }
  return Object.fromEntries(BOXES[was.aspect].map((box) => [box, draft.typed[box] ?? ""]));
}

/** What changes and what's new, or why it can't be saved as typed. */
export function readDraft(
  draft: Draft,
): { fresh: Typed; changed: SavedScore[]; error?: undefined } | { error: string } {
  const typed = typedScores(draft);
  const fresh: Typed = Object.fromEntries(
    typed.filter((a) => !draft.fixes[a]).flatMap((a) => BOXES[a].map((box) => [box, draft.typed[box] ?? ""])),
  );
  const changed: SavedScore[] = [];
  for (const aspect of typed) {
    const was = draft.fixes[aspect];
    if (!was) continue;
    const boxes = fixBoxes(draft, was);
    const read = readFixedDetails({ type: "rating", ...was }, undefined, (name) => boxes[name as Box] ?? "");
    if (read.error !== undefined) return { error: read.error };
    const { score, detail, cloudyPercent = null } = read.value;
    if (score !== was.score || detail !== was.detail || cloudyPercent !== was.cloudyPercent) changed.push(was);
  }
  if (Object.keys(fresh).length > 0 || typed.length === 0) {
    const read = readSeen("rating", (name) => fresh[name as Box] ?? "");
    if (read.error !== undefined) return { error: read.error };
  } else if (changed.length === 0 && draft.typed.notes?.trim()) {
    return { error: "No score changed, so the note has nothing to go with. Empty it, or add it on the batch's page." };
  }
  return { fresh, changed };
}

/** The draft without these scores, once they're saved. Undefined if nothing is left. */
export function without(draft: Draft, saved: readonly RatingAspect[]): Draft | undefined {
  const gone = new Set<string>(saved.flatMap((a) => BOXES[a]));
  const typed: Typed = Object.fromEntries(Object.entries(draft.typed).filter(([box]) => !gone.has(box)));
  // The notes went along with them.
  if (typedScores({ ...draft, typed }).length === 0) return undefined;
  const fixes = Object.fromEntries(Object.entries(draft.fixes).filter(([a]) => !saved.includes(a as RatingAspect)));
  return { typed, fixes };
}

/**
 * The draft once the plant's scores were loaded again. A score it was changing can have a new version:
 * its own, from a save whose answer got lost, so that's done, or another phone's, so it changes that one.
 */
export function settled(draft: Draft, plant: ScorePlant, clock: Clock): Draft | undefined {
  // One that got no answer goes again just as it was sent.
  if (draft.sent) return draft;
  const now = scoresOn(plant, clock);
  const ids = new Set(plant.ratings.map((r) => r.id));
  let next: Draft | undefined = draft;
  for (const was of Object.values(draft.fixes)) {
    if (ids.has(was.id) || !next) continue;
    const latest = now.get(was.aspect);
    const fixes = { ...next.fixes, [was.aspect]: latest };
    if (!latest) delete fixes[was.aspect];
    const retried: Draft = { ...next, fixes };
    const read = latest && readDraft({ typed: { ...retried.typed, notes: undefined }, fixes: { [was.aspect]: latest } });
    const isSaved = latest && read && read.error === undefined && !read.changed.some((c) => c.aspect === was.aspect);
    next = isSaved ? without(retried, [was.aspect]) : retried;
  }
  return next;
}

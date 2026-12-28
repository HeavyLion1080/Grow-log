import type { EventType } from "../../db/event-types";
import { ASPECT_NAMES, RATING_ASPECTS, type RatingAspect } from "../../db/see-and-do";
import type { Stage } from "../batches/batch-status";
import { dayNumber, daysBetween } from "../batches/day-counter";
import { dayIn } from "../batches/event-time";
import { CURE_DAYS } from "../batches/smoke";
import { BUILD, startingScores } from "./score-walk";

// What a hunt asks about each plant this week (T310), worked out from what's logged, so nothing is
// asked twice. Used in the browser, since weeks follow the device's days.

/** What's asked next to the scores, and stays asked until it's answered (a height is weekly too). */
const OTHERS = {
  rooted: "Rooted",
  height: "Height",
  first_pistils: "First pistils",
  sex: "Sex",
  backup: "Take a backup clone",
  dry_weight: "Dry weight",
  trimmed: "Trimmed weight",
  smoke_review: "Smoke review",
} as const;
export type Question = RatingAspect | keyof typeof OTHERS;
export const QUESTIONS: readonly Question[] = ["rooted", ...RATING_ASPECTS, "height", "first_pistils", "sex", "backup", "dry_weight", "trimmed", "smoke_review"];
export const isQuestion = (q: unknown): q is Question => QUESTIONS.some((other) => other === q);
export const questionName = (q: Question) => (q === "amber" ? "Trichomes" : ({ ...ASPECT_NAMES, ...OTHERS } as Record<Question, string>)[q]);
export const isScoreQuestion = (q: Question): q is RatingAspect => RATING_ASPECTS.some((a) => a === q);

type Clock = { day: string; timeZone: string };

/** What the scores asked this week go by. The scoring walk has it too. */
export type WeekPlant = {
  stage?: Stage;
  stageStartedAt?: Date;
  ratings: { aspect: RatingAspect; occurredAt: Date }[];
  hasSprouted: boolean;
  /** Not for a male, a pheno that was let go, or a mother that's only kept. */
  isAsked: boolean;
  /** Questions turned off, for the plant or the whole hunt. */
  skipped: string[];
};
export type QuestionPlant = WeekPlant & {
  id: string;
  name: string;
  label: string;
  isRooted: boolean;
  isAutoflower: boolean;
  isSexKnown: boolean;
  isMother: boolean;
  hasBackup: boolean;
  /** It has none now, but had one that died or was archived (T322). */
  isBackupLost: boolean;
  /** Only the types in ASKED_EVENTS, oldest first. */
  events: { type: EventType; occurredAt: Date; hasWeight: boolean; isUnfinished: boolean; isTrimmedWet: boolean }[];
};
export const ASKED_EVENTS: readonly EventType[] = ["flipped", "first_pistils", "height", "harvested", "frozen", "dry_done", "trimmed", "smoke_review"];

const stageDay = ({ stageStartedAt }: WeekPlant, { day, timeZone }: Clock) =>
  stageStartedAt && dayNumber(stageStartedAt, { today: day, timeZone });

/** In the plant's own week of its stage. Also the 2 days before, so one from day 7 isn't asked again on day 8. */
function isThisWeek(plant: WeekPlant, at: Date, clock: Clock): boolean {
  const day = dayIn(clock.timeZone, at);
  const ago = daysBetween(day, clock.day);
  if (ago < 0) return false;
  const now = stageDay(plant, clock);
  return ago <= 2 || ago <= (now === undefined ? 6 : (now - 1) % 7);
}

/** True if a score from then still answers for this week, or for the whole of veg for how it's built. */
const isStillAnswered = (plant: WeekPlant, { aspect, occurredAt }: WeekPlant["ratings"][number], clock: Clock) =>
  BUILD.includes(aspect) ? !plant.stageStartedAt || occurredAt >= plant.stageStartedAt : isThisWeek(plant, occurredAt, clock);

/** The scores of the plant's week: what the walk starts with, without cuts, and trichomes near the end. */
function weeklyScores(plant: WeekPlant, clock: Clock): RatingAspect[] {
  if (!plant.isAsked || !["Seedling", "Veg", "Flower"].includes(plant.stage ?? "")) return [];
  const day = stageDay(plant, clock);
  if (plant.stage === "Seedling" && !plant.hasSprouted && (day ?? 0) < 8) return [];
  const scores = startingScores(plant, clock);
  if (plant.stage === "Flower" && (day ?? 0) >= 50) scores.push("amber");
  return scores.filter((a) => !plant.skipped.includes(a));
}

/**
 * What the walk asks a plant when it's opened for the week. Scores from before `clock.day` count as
 * answered, and ones from the day itself don't, so a card stays as it is while it's filled in.
 */
export function weekScoresToAsk(plant: WeekPlant, clock: Clock): RatingAspect[] {
  const isAnswered = (a: RatingAspect) =>
    plant.ratings.some((r) => r.aspect === a && dayIn(clock.timeZone, r.occurredAt) < clock.day && isStillAnswered(plant, r, clock));
  return weeklyScores(plant, clock).filter((a) => !isAnswered(a));
}

/** The last flower day a cut still roots well from the lowers. */
const LAST_CUT_DAY = 21;

/** The phenos that lost their last backup while they still grow (T322), each once, and whether it's late for a cut. */
export function lostBackups(plants: QuestionPlant[], clock: Clock): { name: string; isLate: boolean }[] {
  const lost = plants.filter(
    (p) =>
      p.isBackupLost && p.isAsked && !p.isAutoflower && !p.isMother && !p.skipped.includes("backup") && (p.stage === "Veg" || p.stage === "Flower"),
  );
  return [...Map.groupBy(lost, (p) => p.name)].map(([name, own]) => ({
    name,
    isLate: own.every((p) => p.stage === "Flower" && (stageDay(p, clock) ?? 0) > LAST_CUT_DAY),
  }));
}

/** What's still to answer about a plant today. */
export function questionsLeft(plant: QuestionPlant, clock: Clock): Question[] {
  if (!plant.isAsked) return [];
  const day = stageDay(plant, clock);
  // An unknown start only asks what goes for the whole stage.
  const from = (first: number, last = Infinity) => day !== undefined && day >= first && day <= last;
  const latest = (type: EventType) => plant.events.findLast((e) => e.type === type);
  const left: Question[] = weeklyScores(plant, clock).filter(
    (a) => !plant.ratings.some((r) => r.aspect === a && isStillAnswered(plant, r, clock)),
  );
  if (plant.stage === "Clone" && !plant.isRooted && from(8)) left.push("rooted");
  if (plant.stage === "Veg" || plant.stage === "Flower") {
    const isFlower = plant.stage === "Flower";
    // Past the stretch, which can run into the fourth week.
    const isHeightDone = plant.events.some((e) => e.type === "height" && isThisWeek(plant, e.occurredAt, clock));
    if ((!isFlower || from(1, 28)) && !isHeightDone) left.push("height");
    if (isFlower && from(7) && latest("flipped") && !latest("first_pistils")) left.push("first_pistils");
    if (!plant.isSexKnown && (isFlower || from(22))) left.push("sex");
    // Before the flip, or from its lowers right after. Its clones are as old as an autoflower is.
    if (!plant.hasBackup && !plant.isAutoflower && !plant.isMother && (isFlower ? from(1, LAST_CUT_DAY) : from(15))) left.push("backup");
  }
  if (plant.stage === "Dried") {
    const dry = latest("dry_done");
    if (dry && !dry.hasWeight) left.push("dry_weight");
    const trim = latest("trimmed");
    if (trim ? trim.isUnfinished : !latest("harvested")?.isTrimmedWet) left.push("trimmed");
    if (dry && !latest("smoke_review") && daysBetween(dayIn(clock.timeZone, dry.occurredAt), clock.day) >= CURE_DAYS) left.push("smoke_review");
  }
  return QUESTIONS.filter((q) => left.includes(q) && !plant.skipped.includes(q));
}

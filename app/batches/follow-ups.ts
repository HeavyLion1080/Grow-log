import { EVENT_NAMES } from "./event-names";
import { extractTitle } from "./extracts";
import { isPutAway } from "./batch-status";
import { plantName } from "../plants/plants";
import type { EventType } from "../../db/event-types";
import {
  ASPECT_NAMES,
  MAX_DETAIL,
  PROBLEM_ASPECTS,
  PLANT_PARTS,
  PROBLEM_CHOICES,
  RATING_ASPECTS,
  SEVERITY,
  TRAINING_CHOICES,
  type Aspect,
  type PlantPart,
  type RatingAspect,
} from "../../db/see-and-do";
import type { Stage } from "./batch-status";
import { dryTitle } from "./dry";
import { jarTitle } from "./jars";
import { smokeTitle } from "./smoke";
import type { SmokeScores } from "../../db/smoke-review";
import { dayIn } from "./event-time";
import { wateringTitle, type WateringInfo } from "./watering";

// Ratings, problems, trainings and what followed them (T116, T26, T27). What's still waiting is
// worked out from the events, never stored. Used in the browser and on the server.

export type SeenEvent = {
  id: string;
  type: EventType;
  aspect?: Aspect | null;
  detail?: string | null;
  score?: number | null;
  /** Trichomes only (T306): empty on one that only says amber. */
  cloudyPercent?: number | null;
  /** Problems only (T252). */
  plantPart?: PlantPart | null;
  followsEventId?: string | null;
  /** Weights after the harvest only (T88, T81). */
  weightGrams?: number | null;
  trimGrams?: number | null;
  larfGrams?: number | null;
  /** Washes and presses only (T126). */
  outGrams?: number | null;
  /** Smoke reviews only (T29). */
  review?: SmokeScores | null;
  reviewer?: string | null;
  /** Waterings only (T117). */
  watering?: WateringInfo;
  /** Pollinations and pollen only (T118, T119): what it says. */
  breeding?: { text: string };
};

/** A training, also a ticked task that is one, or a problem, also a herm (T295). Undefined for anything else. */
export function followable(e: Pick<SeenEvent, "type" | "detail">): "training" | "problem" | undefined {
  if (e.type === "problem" || e.type === "herm") return "problem";
  return e.type === "training" || (e.type === "task" && e.detail) ? "training" : undefined;
}

/**
 * The first version of an event, back along its fixes. A fixed training has a new ID, but its
 * response still points at the old one, so compare both by this. `replaces` needs voided ones too.
 */
export function rootId(id: string, replaces: ReadonlyMap<string, string | null>): string {
  let root = id;
  // Each event replaces at most one, so this ends. The count guards a bad row.
  for (let steps = 0; steps <= replaces.size; steps++) {
    const older = replaces.get(root);
    if (!older) return root;
    root = older;
  }
  return root;
}

/** What a training or problem is called: "Topping", or "Thrips". */
const targetName = (target: Pick<SeenEvent, "type" | "detail"> | undefined, otherwise: string) =>
  target?.detail ?? (target?.type === "herm" ? "Herm" : otherwise);

/**
 * What the event says, e.g. "Vigor 7 of 10", "Pest: Thrips" or "Topping responded 7 of 10". Undefined
 * for the other kinds of event. `target` is what a follow-up answers, as it is now.
 */
export function eventTitle(
  e: Omit<SeenEvent, "id">,
  target?: Pick<SeenEvent, "type" | "detail">,
): string | undefined {
  switch (e.type) {
    case "rating":
      if (e.aspect === "amber" && typeof e.cloudyPercent === "number" && typeof e.score === "number") {
        return `Trichomes: ${100 - e.cloudyPercent - e.score}% clear, ${e.cloudyPercent}% cloudy, ${e.score}% amber`;
      }
      if (e.aspect === "amber") return `${ASPECT_NAMES.amber} ${e.score}%`;
      return `${e.aspect ? ASPECT_NAMES[e.aspect] : "Rating"} ${e.score} of 10${e.detail ? `, smells like ${e.detail}` : ""}`;
    case "problem":
      return [`${e.aspect ? ASPECT_NAMES[e.aspect] : "Problem"}: ${e.detail}`, severityOf(e.score), e.plantPart && PLANT_PARTS[e.plantPart]].filter(Boolean).join(", ");
    case "training":
      return `Training: ${e.detail}`;
    case "follow_up":
      if (target?.type === "herm") return "Herm dealt with";
      if (target?.type === "problem") return `${targetName(target, "Problem")} cleared up`;
      return e.score
        ? `${targetName(target, "Training")} responded ${e.score} of 10`
        : `${targetName(target, "Training")}: no response needed`;
    case "watered":
      return wateringTitle(e.watering);
    case "pollinated":
    case "pollen_collected":
      return e.breeding?.text;
    case "reversed":
      return e.detail ? `${EVENT_NAMES.reversed}, only some branches` : undefined;
    default:
      return smokeTitle(e) ?? jarTitle(e) ?? extractTitle(e) ?? dryTitle(e);
  }
}

/** How bad a problem is, e.g. "a lot", or undefined if it wasn't said. */
const severityOf = (score: number | null | undefined) => SEVERITY[score as keyof typeof SEVERITY] as string | undefined;

export type OpenItem = {
  eventId: string;
  kind: "training" | "problem";
  /** "Topping", "Thrips" or "Herm". */
  name: string;
  aspect?: Aspect;
  isHerm: boolean;
  /** How bad a problem is now, and what it was before (T252), e.g. "a lot, was a little". */
  how?: string;
  /** When it was first seen. */
  occurredAt: Date;
  isEstimated: boolean;
};

/**
 * Trainings with no response yet, and problems not dealt with, oldest first. `history` is what counts
 * on the batch, with the events from before a split: each new batch answers for itself.
 * The same problem seen again joins the one that's open (T252): one item, that one answer clears.
 */
export function openItems(
  history: (SeenEvent & { occurredAt: Date; isEstimated: boolean; plantCode?: number })[],
  replaces: ReadonlyMap<string, string | null>,
): OpenItem[] {
  const answered = new Set(history.flatMap((e) => (e.followsEventId ? [rootId(e.followsEventId, replaces)] : [])));
  // The same pest on the same plant is the same problem. A herm is one of its own each time.
  const keyOf = (e: (typeof history)[number]) =>
    e.type === "problem" ? JSON.stringify([e.aspect, e.detail?.toLowerCase(), e.plantCode ?? null]) : rootId(e.id, replaces);
  const keys = new Map(history.map((e) => [rootId(e.id, replaces), keyOf(e)]));
  // Up to where in the history each one was answered last: what was seen before that is gone too.
  const answeredUpTo = new Map(history.flatMap((e, i) => (e.followsEventId ? [[keys.get(rootId(e.followsEventId, replaces)), i] as const] : [])));
  const open = history.filter((e, i) => followable(e) && !answered.has(rootId(e.id, replaces)) && i > (answeredUpTo.get(keyOf(e)) ?? -1));
  return [...Map.groupBy(open, keyOf).values()].flatMap((seen) => {
    const [first, e] = [seen[0], seen.at(-1)!];
    const kind = followable(e)!;
    const severities = seen.flatMap((s) => (e.type === "problem" ? (severityOf(s.score) ?? []) : []));
    const before = severities.findLast((s) => s !== severities.at(-1));
    return [
      {
        eventId: e.id,
        kind,
        // Which plant to walk to, if it was logged on one (T332).
        name: `${targetName(e, "Problem")}${e.plantCode ? ` on ${plantName(e.plantCode).toLowerCase()}` : ""}`,
        isHerm: e.type === "herm",
        how: severities.length > 0 ? `${severities.at(-1)}${before ? `, was ${before}` : ""}` : undefined,
        aspect: e.aspect ?? undefined,
        occurredAt: first.occurredAt,
        isEstimated: first.isEstimated,
      },
    ];
  });
}

/**
 * True if it's still worth asking about: a plant that's cut can't respond or be treated any more, but
 * mold matters until it's dry.
 */
export function stillMatters(item: Pick<OpenItem, "aspect">, stage: Stage | undefined): boolean {
  if (isPutAway(stage) || stage === "Archived") return false;
  return stage !== "Drying" || item.aspect === "disease";
}

/** Home counts a training from this many days after it: a response takes a few days to see. */
export const RESPONSE_DAYS = 3;

/** True if Home counts it today: a problem right away, a training after a few days. */
export function isDue(item: Pick<OpenItem, "kind" | "occurredAt">, today: string, timeZone: string): boolean {
  if (item.kind === "problem") return true;
  const day = Date.parse(dayIn(timeZone, item.occurredAt));
  return Date.parse(today) - day >= RESPONSE_DAYS * 86_400_000;
}

// ---- Reading the forms ----

type Get = (name: string) => string;
export type SeenFields = { aspect: Aspect | null; detail: string | null; score: number | null; cloudyPercent?: number | null; plantPart?: PlantPart | null };
type Read<T> = { value: T; error?: undefined } | { value?: undefined; error: string };

/** The value of a pick list whose text box is used instead. */
export const SOMETHING_ELSE = "else";

/** "thrips" typed by hand becomes the listed "Thrips", so the same thing always reads the same. */
function readDetail(get: Get, choices: readonly string[], ask: string): Read<string> {
  const picked = get("detail");
  const text = (picked === SOMETHING_ELSE ? get("detailText") : picked).trim().replace(/\s+/g, " ");
  if (!text) return { error: ask };
  if (text.length > MAX_DETAIL) return { error: `That can't be longer than ${MAX_DETAIL} characters.` };
  return { value: choices.find((c) => c.toLowerCase() === text.toLowerCase()) ?? text };
}

/** What a training was, from the log form or a schedule's task. */
export const readTraining = (get: Get) => readDetail(get, TRAINING_CHOICES, "Pick what was done.");

/** A whole number from `low` to `high`, or undefined. */
function readWhole(text: string, low: number, high: number): number | undefined {
  const n = /^\d{1,3}$/.test(text.trim()) ? Number(text) : NaN;
  return n >= low && n <= high ? n : undefined;
}

function readScore(text: string, aspect?: RatingAspect): Read<number> {
  const score = readWhole(text, 1, 10);
  if (score !== undefined) return { value: score };
  return { error: `${aspect ? ASPECT_NAMES[aspect] : "The response"} must be a whole number from 1 to 10.` };
}

const TRICHOMES = ["clear", "cloudy", "amber"] as const;

/** Clear, cloudy and amber: all three, adding up to 100. Clear isn't kept, since it's the rest. */
function readTrichomes(get: Get, isAmberAloneFine: boolean): Read<SeenFields> {
  const [clear, cloudy, amber] = TRICHOMES.map((name) => readWhole(get(name), 0, 100));
  if (isAmberAloneFine && amber !== undefined && !get("clear").trim() && !get("cloudy").trim()) {
    return { value: { aspect: "amber", detail: null, score: amber, cloudyPercent: null } };
  }
  if (clear === undefined || cloudy === undefined || amber === undefined) {
    return { error: "Fill in clear, cloudy and amber, each a whole number from 0 to 100 percent." };
  }
  if (clear + cloudy + amber !== 100) {
    return { error: `Clear, cloudy and amber have to add up to 100. They're at ${clear + cloudy + amber} now.` };
  }
  return { value: { aspect: "amber", detail: null, score: amber, cloudyPercent: cloudy } };
}

function readRating(get: Get, aspect: RatingAspect, isAmberAloneFine = false): Read<SeenFields> {
  if (aspect === "amber") return readTrichomes(get, isAmberAloneFine);
  const score = readScore(get(aspect), aspect);
  if (score.error !== undefined) return { error: score.error };
  const smell = aspect === "terps" ? get("smell").trim().replace(/\s+/g, " ") : "";
  if (smell.length > MAX_DETAIL) return { error: `The smell can't be longer than ${MAX_DETAIL} characters.` };
  return { value: { aspect, score: score.value, detail: smell || null } };
}

/** How bad a problem is and where on the plant (T252), both optional. */
function readHowBad(get: Get): { score: number | null; plantPart: PlantPart | null } {
  const plantPart = get("plantPart");
  return { score: readWhole(get("howBad"), 1, 3) ?? null, plantPart: Object.hasOwn(PLANT_PARTS, plantPart) ? (plantPart as PlantPart) : null };
}

/** What a new rating, problem or training says. A rating form can hold several: one event for each. */
export function readSeen(type: unknown, get: Get): Read<SeenFields[]> {
  if (type === "rating") {
    if (get("smell").trim() && !get("terps")) return { error: "Rate the terps too, or empty what they smell like." };
    const fields: SeenFields[] = [];
    for (const aspect of RATING_ASPECTS) {
      const boxes = aspect === "amber" ? TRICHOMES : [aspect];
      if (boxes.every((name) => !get(name).trim())) continue;
      const read = readRating(get, aspect);
      if (read.error !== undefined) return { error: read.error };
      fields.push(read.value);
    }
    return fields.length > 0 ? { value: fields } : { error: "Rate at least one thing." };
  }
  if (type === "problem") {
    const aspect = PROBLEM_ASPECTS.find((a) => a === get("aspect"));
    if (!aspect) return { error: "Pick what kind of problem it is." };
    const detail = readDetail(get, PROBLEM_CHOICES[aspect], "Pick which one it is.");
    if (detail.error !== undefined) return { error: detail.error };
    return { value: [{ aspect, detail: detail.value, ...readHowBad(get) }] };
  }
  if (type === "training") {
    const detail = readTraining(get);
    if (detail.error !== undefined) return { error: detail.error };
    return { value: [{ aspect: null, detail: detail.value, score: null }] };
  }
  return { value: [{ aspect: null, detail: null, score: null }] };
}

/** A training's response: 1 to 10, or null for "no response needed". */
export function readResponse(get: Get): Read<number | null> {
  return get("response") === "none" ? { value: null } : readScore(get("response"));
}

/**
 * What "Wrong choice or number" changes an event to. Its aspect stays: another one is another event.
 * `target` is what a follow-up answers.
 */
export function readFixedDetails(
  e: Omit<SeenEvent, "id">,
  target: "training" | "problem" | undefined,
  get: Get,
): Read<SeenFields> {
  const same = { aspect: e.aspect ?? null, detail: e.detail ?? null, score: e.score ?? null };
  // Only one that never said more can stay at amber alone.
  if (e.type === "rating") return readRating(get, e.aspect as RatingAspect, e.cloudyPercent == null);
  if (e.type === "follow_up" && target === "training") {
    const score = readResponse(get);
    return score.error !== undefined ? { error: score.error } : { value: { ...same, score: score.value } };
  }
  if (!followable(e) || e.type === "herm") return { error: "This event has no choice or number to change." };
  const detail =
    e.type === "problem"
      ? readDetail(get, PROBLEM_CHOICES[e.aspect as keyof typeof PROBLEM_CHOICES], "Pick which one it is.")
      : readTraining(get);
  return detail.error !== undefined ? { error: detail.error } : { value: { ...same, detail: detail.value, ...(e.type === "problem" && readHowBad(get)) } };
}

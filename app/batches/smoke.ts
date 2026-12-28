import type { EventType } from "../../db/event-types";
import { MAX_DETAIL } from "../../db/see-and-do";
import {
  MAX_REVIEWER, SMOKE_ASPECTS, SMOKE_NAMES, SMOKE_PARTS, SMOKE_PICKS, type SmokeAspect, type SmokeItem, type SmokeMore, type SmokePick, type SmokeScores,
} from "../../db/smoke-review";
import { daysBetween } from "./day-counter";
import { dayIn } from "./event-time";

// Smoke reviews (T29, T313): one event each, with what was rated and picked in `review`, who by in
// `reviewer` and what it tastes like in `detail`. Used in the browser and on the server.

/** From this many days after dry a review is asked for (Abdul, Dec 28: about a week). */
export const CURE_DAYS = 7;

export type SmokeFields = { review: SmokeScores; reviewer: string | null; detail: string | null };
type SmokeEvent = { type: EventType; review?: SmokeScores | null; reviewer?: string | null; detail?: string | null };

export const isScore = (item: SmokeItem): item is SmokeAspect => Object.hasOwn(SMOKE_NAMES, item);
export const isPick = (item: SmokeItem): item is SmokePick => Object.hasOwn(SMOKE_PICKS, item);

/** What was picked, as a list. */
export const picksOf = (review: SmokeScores | null | undefined, key: SmokePick): string[] => [review?.more?.[key] ?? []].flat();
function pickText(review: SmokeScores | null | undefined, key: SmokePick): string | undefined {
  const names: Record<string, string> = SMOKE_PICKS[key].choices;
  return picksOf(review, key).map((p) => names[p] ?? p).join(", ") || undefined;
}

/** "Smoke review by Sam: Smoothness 7 · Potency 8 · breaks up nice · tastes like gas". The rest is in the table. */
export function smokeTitle(e: SmokeEvent): string | undefined {
  if (e.type !== "smoke_review" || !e.review) return undefined;
  const scores = SMOKE_ASPECTS.flatMap((a) => (e.review![a] ? [`${SMOKE_NAMES[a]} ${e.review![a]}`] : []));
  const breaks = pickText(e.review, "breaks")?.toLowerCase();
  return `Smoke review${e.reviewer ? ` by ${e.reviewer}` : ""}: ${[...scores, ...(breaks ? [breaks] : []), ...(e.detail ? [`tastes like ${e.detail}`] : [])].join(" · ")}`;
}

/** What one part of a review says, or undefined. */
function said({ review, detail }: Pick<SmokeEvent, "review" | "detail">, item: SmokeItem): string | undefined {
  if (isScore(item)) return review?.[item] ? String(review[item]) : undefined;
  if (isPick(item)) return pickText(review, item);
  return (item === "detail" ? detail : review?.more?.aftertaste_like) ?? undefined;
}
const ITEMS = SMOKE_PARTS.flatMap((p) => [...p.quick, ...p.more]);

/** Everything picked in a review, e.g. "Off smells: Hay; When: First smoke of the day". */
export function picksText(review: SmokeScores | null | undefined): string {
  const like = review?.more?.aftertaste_like;
  return [
    ...(Object.keys(SMOKE_PICKS) as SmokePick[]).flatMap((key) => {
      const text = pickText(review, key);
      return text ? [`${SMOKE_PICKS[key].name}: ${text}`] : [];
    }),
    ...(like ? [`Aftertaste like ${like}`] : []),
  ].join("; ");
}

/** True if two say the same, in whatever order the database keeps it. */
export function sameReview(a: Omit<SmokeEvent, "type">, b: Omit<SmokeEvent, "type">): boolean {
  return ITEMS.every((item) => said(a, item) === said(b, item)) && (a.reviewer ?? null) === (b.reviewer ?? null);
}

/** How it looks, worked out from its parts: at least two of them. An older review has one score for its frost and color. */
export function bagAppeal(review: SmokeScores | null | undefined): { score: number; of: SmokeAspect[] } | undefined {
  const parts: SmokeAspect[] = review?.look ? ["structure", "look"] : ["structure", "frost", "color"];
  const of = parts.filter((a) => review?.[a]);
  if (of.length < 2) return undefined;
  return { score: Math.round((of.reduce((sum, a) => sum + review![a]!, 0) / of.length) * 10) / 10, of };
}

/** How long after the latest dry done before it. A length of time, so that day isn't counted. */
type SinceDry = { days: number; isEstimated: boolean };
/** A review, with every dry done of its batch, so the browser can count the days between: they follow the device. */
export type Smoked = { at: Date; isEstimated: boolean; dries: { at: Date; isEstimated: boolean }[] };
type Dated = { type: EventType; occurredAt: Date; isEstimated: boolean };

export const smokedOf = (review: Dated, history: Dated[]): Smoked => ({
  at: review.occurredAt,
  isEstimated: review.isEstimated,
  dries: history.flatMap((d) => (d.type === "dry_done" ? [{ at: d.occurredAt, isEstimated: d.isEstimated }] : [])),
});

function sinceDry({ at, isEstimated, dries }: Smoked, timeZone: string): SinceDry | undefined {
  const day = dayIn(timeZone, at);
  const dry = dries.findLast((d) => dayIn(timeZone, d.at) <= day);
  return dry && { days: daysBetween(dayIn(timeZone, dry.at), day), isEstimated: dry.isEstimated || isEstimated };
}

/** "6 to 30 days after dry": weed smoked fresh and a month later isn't the same thing (T261). */
export function curedText(smoked: Smoked[], timeZone: string): string {
  const known = smoked.flatMap((s) => sinceDry(s, timeZone) ?? []);
  if (known.length === 0) return "smoked before dry done was logged";
  const days = known.map((k) => k.days);
  const [from, to] = [Math.min(...days), Math.max(...days)];
  const about = known.some((k) => k.isEstimated) ? "about " : "";
  const unknown = smoked.length - known.length;
  return `${about}${from === to ? "" : `${from} to `}${to} ${to === 1 ? "day" : "days"} after dry${unknown > 0 ? `, ${unknown} from before dry done was logged` : ""}`;
}

export type ReviewColumn = SmokeFields & {
  id: string;
  occurredAt: Date;
  isEstimated: boolean;
  notes: string | null;
  sinceDry?: SinceDry;
};
type HistoryEvent = SmokeEvent & { id: string; occurredAt: Date; isEstimated: boolean; notes: string | null };

const ITEM_NAMES: Record<SmokeItem, string> = {
  ...SMOKE_NAMES,
  ...(Object.fromEntries(Object.entries(SMOKE_PICKS).map(([key, { name }]) => [key, name])) as Record<SmokePick, string>),
  detail: "Tastes like",
  aftertaste_like: "Aftertaste like",
};

/** A batch's reviews next to each other, oldest first, and a row for whatever one of them says. */
export function reviewTable(
  history: HistoryEvent[],
  timeZone: string,
): { columns: ReviewColumn[]; rows: { key: string; name: string; cells: (string | undefined)[] }[] } {
  const columns = history.flatMap((e): ReviewColumn[] => {
    if (e.type !== "smoke_review" || !e.review) return [];
    return [
      {
        id: e.id,
        occurredAt: e.occurredAt,
        isEstimated: e.isEstimated,
        notes: e.notes,
        review: e.review,
        reviewer: e.reviewer ?? null,
        detail: e.detail ?? null,
        sinceDry: sinceDry(smokedOf(e, history), timeZone),
      },
    ];
  });
  const appeal = columns.map((c) => bagAppeal(c.review));
  const rows = [
    {
      key: "bag",
      name: "Bag appeal",
      cells: appeal.map((a) => a && `${a.score} (${a.of.map((p) => SMOKE_NAMES[p].toLowerCase()).join(", ")})`),
    },
    ...ITEMS.map((item) => ({ key: item, name: ITEM_NAMES[item], cells: columns.map((c) => said(c, item)) })),
  ];
  return { columns, rows: rows.filter((r) => r.cells.some((c) => c !== undefined)) };
}

const ADVICE: Record<string, { fact: string; why: string }> = {
  dust: { fact: "Turned to dust", why: "Often too dry by then: the dry went too far, or the jar dried out." },
  leather: { fact: "Shredded like leather", why: "Often dry outside and still damp inside: dried too fast, or not finished." },
  wet: { fact: "Was still wet", why: "It needed longer, and can mold in a jar like that." },
  hay: { fact: "Smelled like hay", why: "Often dried too fast or jarred too soon. It may fade in the jar." },
  ammonia: { fact: "Smelled like ammonia", why: "Often jarred too wet. Open the jar and check it for mold." },
  musty: { fact: "Smelled musty", why: "Check it for mold." },
};

export type DryHint = { key: string; fact: string; why?: string; at: Date; isEstimated: boolean; sinceDry?: SinceDry };

/**
 * What the reviews say about the dry (T313): how it broke up in the last one that says so, since it
 * changes in the jar, and the off smells of the last one that says, so "None" ends an older one (T261). No advice on a taste from
 * before it was dry.
 */
export function dryHints(history: HistoryEvent[], timeZone: string): DryHint[] {
  const { columns } = reviewTable(history, timeZone);
  return (["breaks", "off_smells"] as const).flatMap((key) => {
    const last = columns.findLast((c) => picksOf(c.review, key).length > 0);
    return picksOf(last?.review, key).flatMap((pick) =>
      ADVICE[pick]
        ? [{ key: pick, fact: ADVICE[pick].fact, why: last!.sinceDry && ADVICE[pick].why, at: last!.occurredAt, isEstimated: last!.isEstimated, sinceDry: last!.sinceDry }]
        : [],
    );
  });
}

/** What the form says. Everything is optional, but a review needs at least one score. */
export function readSmoke(form: FormData): { value: SmokeFields; error?: undefined } | { value?: undefined; error: string } {
  const get = (name: string) => String(form.get(name) ?? "").trim().replace(/\s+/g, " ");
  const review: SmokeScores = {};
  for (const aspect of SMOKE_ASPECTS) {
    const text = get(aspect);
    if (!text) continue;
    const score = /^\d{1,2}$/.test(text) ? Number(text) : NaN;
    if (!(score >= 1 && score <= 10)) return { error: `${SMOKE_NAMES[aspect]} must be a whole number from 1 to 10.` };
    review[aspect] = score;
  }
  if (Object.keys(review).length === 0) return { error: "Rate at least one thing from 1 to 10." };
  const more: SmokeMore = {};
  for (const key of Object.keys(SMOKE_PICKS) as SmokePick[]) {
    const ticked = form.getAll(`smoke-${key}`).map(String).filter(Boolean);
    const pick: { name: string; isSeveral?: true; choices: Record<string, string> } = SMOKE_PICKS[key];
    // In the list's order, whatever order they came in.
    const picked = Object.keys(pick.choices).filter((c) => ticked.includes(c));
    if (picked.length !== ticked.length || (!pick.isSeveral && picked.length > 1)) return { error: `Pick "${pick.name}" from the list.` };
    if (picked.length > 1 && picked.includes("none")) return { error: `"${pick.name}" can't be None and something else.` };
    if (picked.length > 0) more[key] = pick.isSeveral ? picked : picked[0];
  }
  const [detail, aftertaste, reviewer] = [get("tastesLike"), get("smoke-aftertaste_like"), get("reviewer")];
  if (detail.length > MAX_DETAIL) return { error: `What it tastes like can't be longer than ${MAX_DETAIL} characters.` };
  if (aftertaste.length > MAX_DETAIL) return { error: `The aftertaste can't be longer than ${MAX_DETAIL} characters.` };
  if (reviewer.length > MAX_REVIEWER) return { error: `The name can't be longer than ${MAX_REVIEWER} characters.` };
  if (aftertaste) more.aftertaste_like = aftertaste;
  // Left out when empty, so nothing picked always looks the same.
  if (Object.keys(more).length > 0) review.more = more;
  return { value: { review, reviewer: reviewer || null, detail: detail || null } };
}

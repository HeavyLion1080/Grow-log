import type { EventType } from "../../db/event-types";
import { MAX_DETAIL } from "../../db/see-and-do";
import { MAX_REVIEWER, SMOKE_ASPECTS, SMOKE_NAMES, type SmokeAspect, type SmokeScores } from "../../db/smoke-review";
import { daysBetween } from "./day-counter";
import { dayIn } from "./event-time";

// Smoke reviews (T29): one event each, with what was rated in `review`, who by in `reviewer` and what
// it tastes like in `detail`. Used in the browser and on the server.

export type SmokeFields = { review: SmokeScores; reviewer: string | null; detail: string | null };
type SmokeEvent = { type: EventType; review?: SmokeScores | null; reviewer?: string | null; detail?: string | null };

/** "Smoke review by Sam: Smoothness 7, Potency 8, tastes like gas" */
export function smokeTitle(e: SmokeEvent): string | undefined {
  if (e.type !== "smoke_review" || !e.review) return undefined;
  const scores = SMOKE_ASPECTS.flatMap((a) => (e.review![a] ? [`${SMOKE_NAMES[a]} ${e.review![a]}`] : []));
  return `Smoke review${e.reviewer ? ` by ${e.reviewer}` : ""}: ${[...scores, ...(e.detail ? [`tastes like ${e.detail}`] : [])].join(" · ")}`;
}

/** True if two say the same, in whatever order the database keeps the scores. */
export function sameReview(a: Omit<SmokeEvent, "type">, b: Omit<SmokeEvent, "type">): boolean {
  return (
    SMOKE_ASPECTS.every((s) => a.review?.[s] === b.review?.[s]) &&
    (a.reviewer ?? null) === (b.reviewer ?? null) &&
    (a.detail ?? null) === (b.detail ?? null)
  );
}

export type ReviewColumn = SmokeFields & {
  id: string;
  occurredAt: Date;
  isEstimated: boolean;
  notes: string | null;
  /** How long after the latest dry done before it. A length of time, so that day isn't counted. */
  sinceDry?: { days: number; isEstimated: boolean };
};

/** A batch's reviews next to each other, oldest first, and what at least one of them rated. */
export function reviewTable(
  history: (SmokeEvent & { id: string; occurredAt: Date; isEstimated: boolean; notes: string | null })[],
  timeZone: string,
): { columns: ReviewColumn[]; rows: SmokeAspect[] } {
  const day = (e: { occurredAt: Date }) => dayIn(timeZone, e.occurredAt);
  const columns = history.flatMap((e): ReviewColumn[] => {
    if (e.type !== "smoke_review" || !e.review) return [];
    const dry = history.findLast((d) => d.type === "dry_done" && day(d) <= day(e));
    return [
      {
        id: e.id,
        occurredAt: e.occurredAt,
        isEstimated: e.isEstimated,
        notes: e.notes,
        review: e.review,
        reviewer: e.reviewer ?? null,
        detail: e.detail ?? null,
        sinceDry: dry && { days: daysBetween(day(dry), day(e)), isEstimated: dry.isEstimated || e.isEstimated },
      },
    ];
  });
  return { columns, rows: SMOKE_ASPECTS.filter((a) => columns.some((c) => c.review[a])) };
}

/** What the form says. Every score is optional, but a review needs at least one. */
export function readSmoke(get: (name: string) => string): { value: SmokeFields; error?: undefined } | { value?: undefined; error: string } {
  const review: SmokeScores = {};
  for (const aspect of SMOKE_ASPECTS) {
    const text = get(aspect).trim();
    if (!text) continue;
    const score = /^\d{1,2}$/.test(text) ? Number(text) : NaN;
    if (!(score >= 1 && score <= 10)) return { error: `${SMOKE_NAMES[aspect]} must be a whole number from 1 to 10.` };
    review[aspect] = score;
  }
  if (Object.keys(review).length === 0) return { error: "Rate at least one thing." };
  const tidy = (name: string) => get(name).trim().replace(/\s+/g, " ");
  const [detail, reviewer] = [tidy("tastesLike"), tidy("reviewer")];
  if (detail.length > MAX_DETAIL) return { error: `What it tastes like can't be longer than ${MAX_DETAIL} characters.` };
  if (reviewer.length > MAX_REVIEWER) return { error: `The name can't be longer than ${MAX_REVIEWER} characters.` };
  return { value: { review, reviewer: reviewer || null, detail: detail || null } };
}

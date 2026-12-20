import type { EventType } from "@/db/event-types";
import { dayIn } from "./event-time";
import { goesAlong } from "./seed-pop";

// Shared by the form (browser) and the server action. No server-only imports.

/** Stage events whose date can be changed on several batches at once (T57). Not the archive. */
const SHARED_STEPS = [
  "rooted",
  "to_veg",
  "flipped",
  "flowering",
  "harvested",
  "dry_done",
] as const satisfies readonly EventType[];
export type SharedStep = (typeof SHARED_STEPS)[number];

export function isSharedStep(type: unknown): type is SharedStep {
  return SHARED_STEPS.some((step) => step === type);
}

/** One stage event on one batch, for the "also change other batches" list. */
export type StageEventOption = {
  eventId: string;
  batchId: string;
  type: SharedStep;
  occurredAt: Date;
  isEstimated: boolean;
  /** Strain and pheno, e.g. "Gelato #4". */
  name: string;
  label: string;
  /** Where the batch is now, to group the list by zone. */
  zoneId?: string;
  /** Split originals only: how many batches it was split into. They follow its new date. */
  splitInto?: number;
  /** Archived batches have no Fix a mistake button, so they're only counted. */
  isArchived: boolean;
};

type Picked = Pick<StageEventOption, "eventId" | "batchId" | "type" | "occurredAt" | "isEstimated">;

/**
 * The other batches' events of the same type on the same day as the picked one, in the device's
 * time zone. `goesAlong` follows the seed pop rule (T40): if the picked date is a guess, an exact
 * date stays as it is. Archived batches are only counted. The picked batch is left out, also a
 * second event of its own on that day.
 */
export function sameDayEvents(all: StageEventOption[], picked: Picked, timeZone: string) {
  const day = dayIn(timeZone, picked.occurredAt);
  const matches = all.filter(
    (e) =>
      e.batchId !== picked.batchId &&
      e.type === picked.type &&
      dayIn(timeZone, e.occurredAt) === day,
  );
  const listed = matches.filter((e) => !e.isArchived);
  return {
    goesAlong: listed.filter((e) => goesAlong(picked, e, timeZone)),
    /** Exact dates of their own, while the picked one is a guess. */
    staying: listed.filter((e) => !goesAlong(picked, e, timeZone)),
    archived: matches.length - listed.length,
  };
}

/**
 * One warning for several batches: each different warning once, after the batches it's about,
 * sorted so the same batches always give the same text (it's sent back to save anyway).
 */
export function groupedWarning(warnings: { name: string; warning: string }[]): string | undefined {
  if (warnings.length === 0) return undefined;
  const byText = new Map<string, string[]>();
  for (const { name, warning } of warnings) byText.set(warning, [...(byText.get(warning) ?? []), name]);
  return [...byText]
    .map(([warning, names]) => {
      const sorted = names.toSorted((a, b) => a.localeCompare(b));
      const shown = sorted.slice(0, 5).join(", ");
      const more = sorted.length > 5 ? ` and ${sorted.length - 5} more` : "";
      return `${shown}${more}: ${warning}`;
    })
    .toSorted((a, b) => a.localeCompare(b))
    .join(" ");
}

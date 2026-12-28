import { daysBetween, isUnknownStart, type NotedEvent } from "../batches/day-counter";
import { dayIn } from "../batches/event-time";

// Where a pheno came from and when its sex showed (T161, T223, T226). Shared by the form and the server action.

export const MAX_TAG = 30;
export const MAX_SOURCE = 100;

export type PhenoDetails = { tag: string | null; source: string | null; sourceOn: string | null; sexSeenOn: string | null; /** The seeds it was popped from (T120). */ seedLotId: string | null };

/** The details as one text, so a form left open can't save over a change. */
export const detailsKey = (d: PhenoDetails) => JSON.stringify([d.tag, d.source, d.sourceOn, d.sexSeenOn, d.seedLotId]);

const isDay = (text: string) => /^20\d\d-\d\d-\d\d$/.test(text) && !Number.isNaN(Date.parse(text));

export function readTag(text: string): { tag: string | null; error?: undefined } | { error: string } {
  const tag = text.trim();
  return tag.length > MAX_TAG ? { error: `A pack or hunt name can't be longer than ${MAX_TAG} characters.` } : { tag: tag || null };
}

/** `today` is the grower's day. */
export function readDetails(get: (name: string) => string, today: string): (PhenoDetails & { error?: undefined }) | { error: string } {
  const read = readTag(get("tag"));
  if (read.error !== undefined) return read;
  const source = get("source").trim();
  if (source.length > MAX_SOURCE) return { error: `Where it came from can't be longer than ${MAX_SOURCE} characters.` };
  for (const name of ["sourceOn", "sexSeenOn"]) {
    if (get(name) && (!isDay(get(name)) || get(name) > today)) return { error: "Pick a valid day that isn't in the future." };
  }
  return { tag: read.tag, source: source || null, sourceOn: get("sourceOn") || null, sexSeenOn: get("sexSeenOn") || null, seedLotId: get("seedLotId").toLowerCase() || null };
}

/** How long after it was sown, or after its flip, its sex showed: "38 days after it was sown, flower day 9". From its own batches, never from a guessed date. */
export function sexAge(seenOn: string, histories: NotedEvent[][], timeZone: string): string {
  const days = (type: "sown" | "flipped") =>
    histories
      .flat()
      .filter((e) => e.type === type && !e.isEstimated && !isUnknownStart(e))
      .map((e) => dayIn(timeZone, e.occurredAt))
      .filter((day) => day <= seenOn)
      .toSorted();
  const sown = days("sown").at(0);
  const flipped = days("flipped").at(-1);
  const after = sown === undefined ? undefined : daysBetween(sown, seenOn);
  return [after !== undefined && `${after} ${after === 1 ? "day" : "days"} after it was sown`, flipped !== undefined && `flower day ${daysBetween(flipped, seenOn) + 1}`].filter(Boolean).join(", ");
}

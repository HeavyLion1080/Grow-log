import { dayIn } from "../batches/event-time";
import { rootId } from "../batches/follow-ups";
import { readNumber } from "../rooms/readings";
import { addDays } from "../today/due-tasks";

// What was sprayed on a batch, from the IPM turns that were ticked (T288), and what each product's label
// says about it. Plain functions, safe for client components.

/** From a product's label: how long to stay out after spraying, and how many days before a harvest it's allowed. */
export type SprayLabel = { name: string; reentryHours: number | null; harvestDays: number | null };
/** One ticked IPM turn: what was in it, and the notes it logged. */
export type SprayTurn = { products: string[]; eventIds: string[] };
/** The last time a product was on a batch. */
export type Spray = Omit<SprayLabel, "name"> & { product: string; at: Date };

type Logged = { id: string; replacesEventId: string | null };

export const labelKey = (name: string) => name.trim().toLowerCase();

/**
 * Each product's last spray on a batch, newest first. `history` is what still counts, so a turn that was
 * taken back is gone, and one with a fixed date has the new one. `all` is every event, to follow the fixes.
 */
export function lastSprays(history: (Logged & { occurredAt: Date })[], all: Logged[], turns: SprayTurn[], labels: SprayLabel[]): Spray[] {
  if (turns.length === 0) return [];
  const replaces = new Map(all.map((e) => [e.id, e.replacesEventId]));
  const productsOf = new Map(turns.flatMap((t) => t.eventIds.map((id) => [id, t.products] as const)));
  const last = new Map<string, Spray>();
  for (const e of history) {
    for (const product of productsOf.get(rootId(e.id, replaces)) ?? []) {
      const before = last.get(labelKey(product));
      if (before && before.at > e.occurredAt) continue;
      const label = labels.find((l) => labelKey(l.name) === labelKey(product));
      last.set(labelKey(product), { product, at: e.occurredAt, reentryHours: label?.reentryHours ?? null, harvestDays: label?.harvestDays ?? null });
    }
  }
  return [...last.values()].sort((a, b) => +b.at - +a.at || a.product.localeCompare(b.product));
}

/** The first day a batch can be harvested after a spray, or undefined if its label isn't filled in. */
export const harvestFrom = (s: Spray, timeZone: string): string | undefined =>
  s.harvestDays === null ? undefined : addDays(dayIn(timeZone, s.at), s.harvestDays);

/** The sprays a harvest on this day would come too soon after. One sprayed after it isn't on it. */
export const tooSoon = (sprays: Spray[], day: string, timeZone: string): Spray[] =>
  sprays.filter((s) => dayIn(timeZone, s.at) <= day && day < (harvestFrom(s, timeZone) ?? ""));

/** What the labels form sends: a name, hours and days per product. Both empty takes the label off. */
export function readLabels(rows: { names: string[]; hours: string[]; days: string[] }): { labels: SprayLabel[]; error?: undefined } | { error: string } {
  const labels: SprayLabel[] = [];
  for (const [i, typed] of rows.names.entries()) {
    const name = typed.trim();
    if (!name || name.length > 100) return { error: "Reload the page and try again." };
    const hours = readNumber(rows.hours[i] ?? "", `${name}, hours to stay out`, 0, 168, "", 0);
    if (hours.error !== undefined) return { error: hours.error };
    const days = readNumber(rows.days[i] ?? "", `${name}, days before harvest`, 0, 120, "", 0);
    if (days.error !== undefined) return { error: days.error };
    labels.push({ name, reentryHours: hours.value, harvestDays: days.value });
  }
  return { labels };
}

/** A label as one text, to tell if it was changed since a form opened. */
export const labelValues = (l: Pick<SprayLabel, "reentryHours" | "harvestDays">) => `${l.reentryHours ?? ""}|${l.harvestDays ?? ""}`;

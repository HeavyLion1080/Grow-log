import { dayIn } from "../batches/event-time";
import { byName } from "../batches/short-list";

// What the harvest screen shows. No server-only imports.

export type InFlower = { id: string; name: string; label: string; zoneId?: string };
export type ZoneOption = { id: string; name: string };

/** True if every typed word is in the batch's name or label, e.g. "og 4" finds "OG Kush #4". */
export function matches(search: string, { name, label }: { name: string; label: string }): boolean {
  const text = `${name} ${label}`.toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/** The batches in each zone, in the order the zones are given, and then those without a zone. */
export function byZone<T extends InFlower>(
  batches: T[],
  zones: ZoneOption[],
): (ZoneOption & { batches: T[] })[] {
  const inZone = new Map<string, T[]>(zones.map((z) => [z.id, []]));
  const noZone: T[] = [];
  for (const b of batches) (inZone.get(b.zoneId ?? "") ?? noZone).push(b);
  return [
    ...zones.map((z) => ({ ...z, batches: inZone.get(z.id) ?? [] })),
    { id: "none", name: "No zone yet", batches: noZone },
  ]
    .filter((z) => z.batches.length > 0)
    .map((z) => ({ ...z, batches: z.batches.sort(byName) }));
}

/** The harvests on one day (YYYY-MM-DD) of the grower's calendar, the newest first. */
export function harvestedOn<T extends { occurredAt: Date }>(
  harvests: T[],
  day: string,
  timeZone: string,
): T[] {
  return harvests
    .filter((h) => dayIn(timeZone, h.occurredAt) === day)
    .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
}

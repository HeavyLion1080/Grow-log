import { isCurrent, type Stage } from "../batches/batch-status";
import { dayIn } from "../batches/event-time";
import { stillMatters, type OpenItem } from "../batches/follow-ups";

// Trainings waiting for a response and problems not dealt with, on every batch (T27, T116).

type Batch = {
  id: string;
  label: string;
  strainName: string;
  phenoNumber: number;
  zoneId?: string;
  plantCount: number;
  stage?: Stage;
  isSplitUndone: boolean;
  splitInto?: unknown;
  openItems: OpenItem[];
};
export type WaitingItem = OpenItem &
  Pick<Batch, "label" | "strainName" | "phenoNumber" | "zoneId" | "plantCount"> & { batchId: string };

/** What's still worth asking about, on batches that are growing, or drying for a disease. */
export function waitingOf(batches: Batch[]): WaitingItem[] {
  return batches
    .filter((b) => isCurrent(b) && b.plantCount > 0)
    .flatMap(({ id: batchId, label, strainName, phenoNumber, zoneId, plantCount, stage, openItems }) =>
      openItems
        .filter((item) => stillMatters(item, stage))
        .map((item) => ({ ...item, batchId, label, strainName, phenoNumber, zoneId, plantCount })),
    );
}

type Grouped = Pick<OpenItem, "kind" | "aspect" | "name" | "occurredAt">;
export type WaitingGroup<T extends Grouped = WaitingItem> = { key: string; day: string; items: T[] };

/** The same training or problem on the same day together, since a room is topped or treated at once. */
export function groupWaiting<T extends Grouped>(items: T[], timeZone: string): WaitingGroup<T>[] {
  const groups = new Map<string, WaitingGroup<T>>();
  for (const item of items.toSorted((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())) {
    const day = dayIn(timeZone, item.occurredAt);
    const key = JSON.stringify([item.kind, item.aspect, item.name, day]);
    const group = groups.get(key);
    if (group) group.items.push(item);
    else groups.set(key, { key, day, items: [item] });
  }
  return [...groups.values()];
}

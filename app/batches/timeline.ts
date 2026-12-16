import type { EventType } from "@/db/event-types";

type LoggedEvent = {
  id: string;
  type: EventType;
  zoneId: string | null;
  lossCount: number | null;
  voidsEventId: string | null;
  occurredAt: Date;
  isEstimated: boolean;
  notes: string | null;
};

type BatchLink = { id: string; label: string };
export type SplitPartLink = BatchLink & { startingPlantCount: number };

export type TimelineBatch = BatchLink & {
  /** Every event logged on this batch, also voided ones and voids. Oldest first. */
  logged: LoggedEvent[];
  splitFrom?: BatchLink;
  splitInto?: SplitPartLink[];
};

export type TimelineItem = {
  id: string;
  type: EventType;
  occurredAt: Date;
  isEstimated: boolean;
  zoneName?: string;
  lossCount: number | null;
  notes: string | null;
  /** Set if it was logged on another batch, before this one was split off. */
  loggedOn?: BatchLink;
  /** Set if it was marked as a mistake. */
  voided?: { reason: string | null };
  /** The batches a split made, if it was this batch that was split. */
  splitInto?: SplitPartLink[];
};

/**
 * Every event on a batch's timeline, newest first. A batch made by a split starts with the events
 * of the batch it came from that still count, without losses: those plants were never part of it.
 * `lossesOn` are the batches that do have some. Voided events are only there for the batch itself.
 */
export function timelineOf(
  batch: TimelineBatch,
  batchById: (id: string) => TimelineBatch | undefined,
  zoneName: (zoneId: string) => string | undefined,
): { items: TimelineItem[]; lossesOn: BatchLink[] } {
  // The first batch, the one split off from it, and so on up to this one.
  const line: TimelineBatch[] = [batch];
  for (let first = batch; first.splitFrom; first = line[0]) {
    const original = batchById(first.splitFrom.id);
    if (!original) break;
    line.unshift(original);
  }

  const items: TimelineItem[] = [];
  const lossesOn: BatchLink[] = [];
  for (const source of line) {
    const { id, label, logged, splitInto } = source;
    const isOwn = source === batch;
    const voids = new Map(logged.map((e) => [e.voidsEventId, e]));
    for (const event of logged) {
      const voidedBy = voids.get(event.id);
      // A void shows on the event it voids.
      if (event.type === "voided" || (voidedBy && !isOwn)) continue;
      if (event.type === "loss" && !isOwn) {
        if (!lossesOn.some((other) => other.id === id)) lossesOn.push({ id, label });
        continue;
      }
      items.push({
        id: event.id,
        type: event.type,
        occurredAt: event.occurredAt,
        isEstimated: event.isEstimated,
        // Only on moves. A batch's first move already says where it started.
        zoneName: event.type === "moved" && event.zoneId ? zoneName(event.zoneId) : undefined,
        lossCount: event.lossCount,
        notes: event.notes,
        loggedOn: isOwn ? undefined : { id, label },
        voided: voidedBy && { reason: voidedBy.notes },
        splitInto: event.type === "split" && isOwn && !voidedBy ? splitInto : undefined,
      });
    }
  }
  return { items: items.reverse(), lossesOn };
}

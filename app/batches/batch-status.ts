import type { EventType } from "@/db/event-types";

export type Stage = "Seedling" | "Clone" | "Veg" | "Flower" | "Drying" | "Dried" | "Archived";

// Events that put a batch in a new stage. The rest (rooted, moved, loss, note) don't.
const STAGE_AFTER: Partial<Record<EventType, Stage>> = {
  sown: "Seedling",
  cloned: "Clone",
  to_veg: "Veg",
  flipped: "Flower",
  harvested: "Drying",
  dry_done: "Dried",
  archived: "Archived",
};

/** True if this event puts a batch in a new stage. */
export function changesStage(type: EventType): boolean {
  return STAGE_AFTER[type] !== undefined;
}

export type StatusEvent = { type: EventType; zoneId: string | null; lossCount: number | null };

export type BatchStatus = {
  stage?: Stage;
  /** A milestone within the clone stage, so it's only true until the batch moves on. */
  isRooted: boolean;
  zoneId?: string;
  plantCount: number;
};

/**
 * Works out where a batch stands from its events, which must already be
 * sorted by occurredAt, then createdAt (oldest first).
 */
export function batchStatus(startingPlantCount: number, events: StatusEvent[]): BatchStatus {
  let stage: Stage | undefined;
  let hasRooted = false;
  let zoneId: string | undefined;
  let lost = 0;

  for (const event of events) {
    stage = STAGE_AFTER[event.type] ?? stage;
    if (event.type === "rooted") hasRooted = true;
    if (event.type === "moved") zoneId = event.zoneId ?? zoneId;
    if (event.type === "loss") lost += event.lossCount ?? 0;
  }

  return {
    stage,
    isRooted: hasRooted && stage === "Clone",
    zoneId,
    // Never below 0, even if the logged losses add up to more than the batch started with.
    plantCount: Math.max(0, startingPlantCount - lost),
  };
}

// Plain constants, safe to import from client components (no Drizzle imports).
export const EVENT_TYPES = [
  "sown",
  "cloned",
  "rooted",
  "moved",
  "to_veg",
  "flipped",
  "harvested",
  "dry_done",
  "archived",
  "loss",
  "note",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

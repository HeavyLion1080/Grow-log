// Plain constants, safe to import from client components (no Drizzle imports).
// A room's type is only a label: it never changes a batch's stage or day counts.
export const ROOM_TYPES = ["clone", "veg", "flower", "drying", "freezer"] as const;
export type RoomType = (typeof ROOM_TYPES)[number];

/** Where cut plants go: a move into one asks about the harvest (T79, T127). */
export const isHarvestRoom = (type: RoomType | undefined) => type === "drying" || type === "freezer";

export function isRoomType(value: unknown): value is RoomType {
  return ROOM_TYPES.some((type) => type === value);
}

/** "clone, veg, flower, drying, or freezer": the types to pick from, for error messages. */
export const ROOM_TYPE_CHOICES = `${ROOM_TYPES.slice(0, -1).join(", ")}, or ${ROOM_TYPES.at(-1)}`;

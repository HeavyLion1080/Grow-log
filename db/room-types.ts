// Plain constants, safe to import from client components (no Drizzle imports).
// A room's type is only a label: it never changes a batch's stage or day counts.
export const ROOM_TYPES = ["clone", "veg", "flower", "drying"] as const;
export type RoomType = (typeof ROOM_TYPES)[number];

export function isRoomType(value: unknown): value is RoomType {
  return ROOM_TYPES.some((type) => type === value);
}

/** "clone, veg, flower, or drying": the types to pick from, for error messages. */
export const ROOM_TYPE_CHOICES = `${ROOM_TYPES.slice(0, -1).join(", ")}, or ${ROOM_TYPES.at(-1)}`;

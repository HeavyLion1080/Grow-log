// Plain constants, safe to import from client components (no Drizzle imports).
export const ROOM_TYPES = ["clone", "veg", "flower"] as const;
export type RoomType = (typeof ROOM_TYPES)[number];

export function isRoomType(value: unknown): value is RoomType {
  return ROOM_TYPES.some((type) => type === value);
}

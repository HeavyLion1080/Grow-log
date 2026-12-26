type Placed = { type: string; occurredAt: Date };

/**
 * When a move is logged again with another zone, so it stays between the same events. `own` is every
 * event on the batch that still counts, oldest first. Logged again at the same time, it would
 * sort after any other event at that exact time, so then it goes 1 ms before those.
 * `keepsCreatedAt` is for a move with events at that exact time on both sides, like a start and a
 * later move that were all backdated to the same day. Going 1 ms earlier would put it before the
 * start, so it needs the old move's createdAt to keep its place.
 */
export function zoneFixPlace<T extends Placed>(
  own: T[],
  move: T,
): { occurredAt: Date; keepsCreatedAt: boolean } {
  const index = own.indexOf(move);
  const isSameTime = (e: T) => e.occurredAt.getTime() === move.occurredAt.getTime();
  const { occurredAt } = move;
  if (!own.slice(index + 1).some(isSameTime)) return { occurredAt, keepsCreatedAt: false };
  if (own.slice(0, index).some(isSameTime)) return { occurredAt, keepsCreatedAt: true };
  return { occurredAt: new Date(occurredAt.getTime() - 1), keepsCreatedAt: false };
}

/**
 * What a zone fix did to where the batch is now: nothing on a split original, whose plants are in
 * the batches split from it (T51); nothing if it moved again since; or its current zone changed.
 */
export function zoneFixOutcome<T extends { type: string }>(
  own: T[],
  move: T,
): "split" | "movedAgain" | "current" {
  if (own.some((e) => e.type === "split")) return "split";
  const after = own.slice(own.indexOf(move) + 1);
  return after.some((e) => e.type === "moved") ? "movedAgain" : "current";
}

/**
 * Why a move's new zone looks wrong, or undefined if it looks fine. Only looks at the batch's own
 * moves: the first one after a split often stays in the original's zone.
 */
export function sameZoneWarning<T extends { type: string; zoneId: string | null }>(
  own: T[],
  move: T,
  zoneId: string,
  zoneName: string,
): string | undefined {
  const moves = own.filter((e) => e.type === "moved");
  const index = moves.indexOf(move);
  const isBefore = index > 0 && moves[index - 1].zoneId === zoneId;
  const isAfter = moves[index + 1]?.zoneId === zoneId;
  if (isBefore && isAfter) return `The moves before and after this one also go to ${zoneName}.`;
  if (isBefore) return `The move before this one also goes to ${zoneName}.`;
  if (isAfter) return `The move after this one also goes to ${zoneName}.`;
  return undefined;
}

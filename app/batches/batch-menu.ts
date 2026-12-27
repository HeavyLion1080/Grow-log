// What the menu on the Batches page lists, and which form a link or a batch can open (T185, T187).
import { NO_ZONE } from "./checklist-groups";
import { startingCut, startingPopStrain } from "./form-start";
import { harvestCheck } from "./harvest";

export const FORM_NAMES = {
  pop: "Pop seeds",
  add: "Add batch",
  existing: "Add existing batch",
  move: "Move several",
  harvest: "Harvest several",
  note: "Note several",
  see: "Log training, problem or rating",
  water: "Log watering or feeding",
} as const;

export type FormKind = keyof typeof FORM_NAMES;

/** The forms that can be used now, in the menu's order. */
export function menuItems({
  hasStrain,
  hasPheno,
  hasRoom,
  currentCount,
  harvestableCount,
  waterableCount,
}: {
  hasStrain: boolean;
  hasPheno: boolean;
  hasRoom: boolean;
  currentCount: number;
  /** Current batches in flower with plants left. */
  harvestableCount: number;
  /** Current batches that are growing, with plants left (`canWater`). */
  waterableCount: number;
}): FormKind[] {
  const can: Record<FormKind, boolean> = {
    // Popping seeds makes its own phenos, so any strain will do.
    pop: hasStrain && hasRoom,
    add: hasPheno && hasRoom,
    existing: hasPheno && hasRoom,
    move: currentCount >= 2,
    harvest: harvestableCount >= 2,
    note: currentCount >= 2,
    see: currentCount >= 2,
    // Also with a single batch: it's logged here only.
    water: waterableCount >= 1,
  };
  return (Object.keys(FORM_NAMES) as FormKind[]).filter((kind) => can[kind]);
}

/**
 * The form a `?pop=` (T180) or `?cut=` (T215) link asks for, and what to fill in. Pass no strains
 * for a form that can't be used.
 */
export function linkedForm(
  search: string,
  popStrains: { id: string }[],
  addStrains: { id: string; phenos: { id: string }[] }[],
) {
  const params = new URLSearchParams(search);
  const strainId = startingPopStrain(popStrains, params.get("pop") ?? undefined);
  if (strainId) return { kind: "pop" as const, param: "pop" as const, strainId };
  const cut = startingCut(addStrains, params.get("cut") ?? undefined);
  return cut && { kind: "add" as const, param: "cut" as const, ...cut };
}

/**
 * The room Harvest several would open on for this batch: its own, if it can be harvested and another
 * batch there can too. `current` is every current batch.
 */
export function harvestRoomFor(
  batch: { id: string; zoneId?: string | null; stage?: Parameters<typeof harvestCheck>[0]["stage"]; plantCount: number },
  current: (typeof batch)[],
  rooms: { id: string; tables: { zones: { id: string }[] }[] }[],
): string | undefined {
  const roomOf = new Map(
    rooms.flatMap((r) => r.tables.flatMap((t) => t.zones.map((z) => [z.id, r.id] as const))),
  );
  const room = (zoneId?: string | null) => roomOf.get(zoneId ?? "") ?? NO_ZONE;
  if (harvestCheck(batch) !== "harvest") return undefined;
  const id = room(batch.zoneId);
  const isAnother = current.some(
    (b) => b.id !== batch.id && room(b.zoneId) === id && harvestCheck(b) === "harvest",
  );
  return isAnother ? id : undefined;
}

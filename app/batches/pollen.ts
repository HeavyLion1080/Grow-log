import { isHarvestRoom } from "../../db/room-types";
import type { PhenoSex } from "@/db/pheno-sex";
import type { RoomOption } from "./batch-form";
import { placesOf } from "./batch-view";
import type { Stage } from "./batch-status";
import type { Herm } from "./sex-tags";
import { canWater } from "./watering";
import type { MovingBatch, ZoneUse } from "./zone-use";

// Males and herms near plants in flower, which their pollen can seed (T292, T294). Plain functions.

type Marked = { sex?: PhenoSex | null; herm?: Herm; stage?: Stage; plantCount: number };
export type PollenMarks = {
  /** It can give off pollen: a male, or a herm that wasn't dealt with. */
  pollen?: "male" | Exclude<Herm, "dealt with">;
  /** It's in flower and can be seeded. A male in flower isn't something to protect. */
  canBeSeeded?: true;
};

/** What its pollen comes from, or undefined if it has none. */
export const pollenOf = (b: Pick<Marked, "sex" | "herm">): PollenMarks["pollen"] =>
  b.sex === "male" ? "male" : b.herm === "dealt with" ? undefined : b.herm;

/** What a batch is here, while it's growing. */
export function pollenMarks(b: Marked): PollenMarks {
  if (!canWater(b)) return {};
  const pollen = pollenOf(b);
  return { ...(pollen && { pollen }), ...(b.stage === "Flower" && b.sex !== "male" && { canBeSeeded: true as const }) };
}

/** "male", "hermed" or "hermed before the split". */
export const pollenWord = (pollen: NonNullable<PollenMarks["pollen"]>) =>
  ({ male: "male", own: "hermed", "before split": "hermed before the split" })[pollen];

/** The males and herms that share a room with other batches in flower, by room. Pass the current batches. */
export function pollenRisks<T extends Marked & { id: string; zoneId?: string | null }>(
  batches: T[],
  rooms: RoomOption[],
): { id: string; name: string; risks: T[] }[] {
  const places = placesOf(rooms);
  return rooms.flatMap(({ id, name }) => {
    const here = batches.filter((b) => places.get(b.zoneId ?? "")?.room.id === id).map((b) => ({ b, ...pollenMarks(b) }));
    const risks = here.filter((r) => r.pollen && here.some((other) => other !== r && other.canBeSeeded)).map((r) => r.b);
    return risks.length > 0 ? [{ id, name, risks }] : [];
  });
}

export type PollenAhead = {
  roomName: string;
  /** Moving males and herms, near something in flower that's there already or moves with them. */
  coming: MovingBatch[];
  /** Batches in flower are in that room now. */
  hasFlower: boolean;
  /** Males and herms in the room now, while something in flower moves in. */
  there: MovingBatch[];
};

/**
 * What a move to a zone would put together (T294). A batch that's in that room already isn't moving
 * in: Home says that one (`pollenRisks`). A split does count it (`splitPollenAhead`).
 */
export function pollenAhead(use: ZoneUse, rooms: RoomOption[], zoneId: string, moving: MovingBatch[]): PollenAhead | undefined {
  const room = rooms.find((r) => zonesIn(r).includes(zoneId));
  return room && pollenIn(use, room, moving);
}

const zonesIn = (room: RoomOption) => room.tables.flatMap((t) => t.zones.map((z) => z.id));

/** The same for a room, e.g. when a whole table moves into it (T298). */
export function pollenIn(use: ZoneUse, room: RoomOption, moving: MovingBatch[]): PollenAhead | undefined {
  // What's in flower goes into a drying room to be cut.
  if (isHarvestRoom(room.type)) return undefined;
  const now = zonesIn(room).flatMap((id) => use[id] ?? []);
  const movers = moving.filter((m) => !now.some((b) => b.id === m.id));
  const coming = movers.filter((m) => m.pollen && [...now, ...movers].some((b) => b.id !== m.id && b.canBeSeeded));
  const there = movers.some((m) => m.canBeSeeded) ? now.filter((b) => b.pollen) : [];
  if (coming.length + there.length === 0) return undefined;
  return { roomName: room.name, coming, hasFlower: now.some((b) => b.canBeSeeded), there };
}

/**
 * The same for a new batch from a split (T301). In another zone of its own room it counts as put there,
 * since it gets a spot of its own. Left in the zone the batch stands in now, nothing changes.
 * `otherZones` is where the other new batches go: a hermed batch in flower split into one empty room
 * can still seed itself there (T298). Not said in the room it's in, where its plants were together already.
 */
export function splitPollenAhead(use: ZoneUse, rooms: RoomOption[], zoneId: string, batch: MovingBatch, otherZones: string[] = []): PollenAhead | undefined {
  const zones = rooms.map(zonesIn).find((ids) => ids.includes(zoneId)) ?? [];
  const isInRoom = zones.some((id) => use[id]?.some((b) => b.id === batch.id));
  // Each needs an ID of its own, or it would be taken for the same plants.
  const along = isInRoom ? [] : otherZones.filter((id) => zones.includes(id)).map((_, i) => ({ ...batch, id: `${batch.id} ${i}` }));
  const isHere = use[zoneId]?.some((b) => b.id === batch.id);
  const others = Object.fromEntries(Object.entries(use).map(([id, list]) => [id, list.filter((b) => b.id !== batch.id)]));
  const found = pollenAhead(isHere ? use : others, rooms, zoneId, [batch, ...along]);
  return found && { ...found, coming: found.coming.filter((m) => m.id === batch.id) };
}

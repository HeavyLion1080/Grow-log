import type { PhenoSex } from "@/db/pheno-sex";
import type { RoomOption } from "./batch-form";
import { placesOf } from "./batch-view";
import type { Stage } from "./batch-status";
import type { Herm } from "./sex-tags";
import { canWater } from "./watering";

type PollenBatch = { id: string; sex: PhenoSex | null; herm?: Herm; stage?: Stage; plantCount: number; zoneId?: string | null };

/**
 * The growing males and herms that share a room with other batches in flower, by room, since their
 * pollen can seed those (T292). Pass the current batches. A male in flower isn't something to protect.
 */
export function pollenRisks<T extends PollenBatch>(batches: T[], rooms: RoomOption[]): { id: string; name: string; risks: T[] }[] {
  const places = placesOf(rooms);
  const growing = batches.filter(canWater);
  return rooms.flatMap(({ id, name }) => {
    const here = growing.filter((b) => places.get(b.zoneId ?? "")?.room.id === id);
    const risks = here.filter(
      (b) =>
        (b.sex === "male" || b.herm) &&
        here.some((other) => other !== b && other.stage === "Flower" && other.sex !== "male"),
    );
    return risks.length > 0 ? [{ id, name, risks }] : [];
  });
}

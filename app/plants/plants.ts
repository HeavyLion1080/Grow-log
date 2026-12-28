import type { PlantMark } from "./marks";

// Which batch each plant is in and what's missing (T320). Plain functions, tested without a database.

export type PlaceRow = { batchId: string; spot: number | null; zoneId: string | null; isGone: boolean };
export type PlantRow = { id: string; code: number; batchId: string; place?: PlaceRow; marks: PlantMark[] };

export type PlantBatch = {
  id: string;
  zoneId?: string;
  isSplitUndone: boolean;
  splitFrom?: { id: string };
  splitInto?: { id: string }[];
};

export type Plant = {
  id: string;
  code: number;
  batchId: string;
  /** Its batch was split up, and nobody said which new batch it went to. */
  isUnsorted: boolean;
  isGone: boolean;
  /** Only while its batch is in the zone it was picked in. */
  spot?: number;
  marks: PlantMark[];
};

/** Where every plant is now. One in a batch whose split was undone is back on the batch it came from. */
export function plantsNow(rows: PlantRow[], batchById: (id: string) => PlantBatch | undefined): Plant[] {
  return rows
    .flatMap(({ id, code, batchId, place, marks }): Plant[] => {
      let batch = batchById(place?.batchId ?? batchId);
      while (batch?.isSplitUndone && batch.splitFrom) batch = batchById(batch.splitFrom.id);
      if (!batch) return [];
      return [
        {
          id,
          code,
          batchId: batch.id,
          isUnsorted: batch.splitInto !== undefined,
          isGone: place?.isGone ?? false,
          spot: place?.spot && place.batchId === batch.id && place.zoneId === batch.zoneId ? place.spot : undefined,
          marks,
        },
      ];
    })
    .sort((a, b) => a.code - b.code);
}

export type BatchPlants = {
  /** The ones in this batch now. */
  own: Plant[];
  gone: Plant[];
  /** From the batch it was split from, with no new batch picked yet. */
  unsorted: Plant[];
  /** How many more plants the batch has than IDs, or fewer if it's below 0. */
  missing: number;
};

/** A batch's plants, against how many its events say it has. */
export function batchPlants(plants: Plant[], batch: PlantBatch & { plantCount: number }, batchById: (id: string) => PlantBatch | undefined): BatchPlants {
  const inIt = plants.filter((p) => p.batchId === batch.id);
  const own = inIt.filter((p) => !p.isGone);
  const line: string[] = [];
  for (let from = batch.splitFrom; from && !line.includes(from.id); from = batchById(from.id)?.splitFrom) line.push(from.id);
  return {
    own,
    gone: inIt.filter((p) => p.isGone),
    unsorted: plants.filter((p) => p.isUnsorted && !p.isGone && line.includes(p.batchId)),
    missing: batch.plantCount - own.length,
  };
}

export const plantName = (code: number) => `Plant ${code}`;

const SPOT_NAMES = ["back left", "back middle", "back right", "middle left", "middle", "middle right", "front left", "front middle", "front right"];
/** A spot in words, e.g. "back left". The front is the side nearest to you as you walk into the room. */
export const spotName = (spot: number) => SPOT_NAMES[spot - 1];

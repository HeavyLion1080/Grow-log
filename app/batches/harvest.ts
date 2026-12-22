import { batchStatus, changesStage, type Stage, type StatusEvent } from "./batch-status";

// What Harvest several (T91) does with each ticked batch, and when a move into a drying room asks
// about a harvest (T79). Used in the browser and on the server.

type Standing = { stage?: Stage; plantCount: number };

export type HarvestCheck =
  | "harvest"
  /** Harvested or dried already, maybe on another phone. It never gets a second harvest here. */
  | "already harvested"
  /** It lost every plant, but stays in flower until it's archived. */
  | "no plants"
  /** Not in flower any more, e.g. archived or back in veg, so the page was out of date. */
  | "not in flower";

/** Whether a batch can be harvested along with others, from how it stands right now. */
export function harvestCheck({ stage, plantCount }: Standing): HarvestCheck {
  if (stage === "Drying" || stage === "Dried") return "already harvested";
  if (stage !== "Flower") return "not in flower";
  return plantCount === 0 ? "no plants" : "harvest";
}

/**
 * Whether a move into a drying room asks to log the harvest too (T79): the batch is still in flower
 * now, and was on the day of the move. `before` and `after` are its events around the move.
 */
export function asksForHarvest(
  now: Standing,
  startingPlantCount: number,
  before: StatusEvent[],
  after: StatusEvent[],
): boolean {
  return (
    harvestCheck(now) === "harvest" &&
    batchStatus(startingPlantCount, before).stage === "Flower" &&
    !after.some((e) => changesStage(e.type))
  );
}

/** The question a move into a drying room asks. `moving` is every batch that would move. */
export type HarvestQuestion = {
  /** Which batches it's about and the day. Sent back with the answer, so a different one asks again. */
  key: string;
  /** The day of the move, YYYY-MM-DD. */
  day: string;
  batches: number;
  plants: number;
  moving: number;
};

/** The question's key, the same for the same batches in any order. */
export function harvestKey(day: string, batchIds: string[]): string {
  return [day, ...batchIds.toSorted()].join(" ");
}

/** Why a batch can't be harvested on the picked day: its flower stage only started after it. */
export function beforeFlowerError(startedOn: string, isEstimated: boolean): string {
  return isEstimated
    ? `it started flowering later than that, on ${startedOn}, but that date is only a guess. Fix it first with "Fix a mistake" on the batch, or pick another date.`
    : `it only started flowering on ${startedOn}. Pick a later date, or untick it.`;
}

type StrainRef = { strainId: string; strainName: string; breeder: string };

/** The strains of the batches listed, by name, to tick or untick all of one. */
export function strainsOf<T extends StrainRef & { id: string }>(
  batches: T[],
): { id: string; name: string; batchIds: string[] }[] {
  const byId = new Map<string, T[]>();
  for (const b of batches) byId.set(b.strainId, [...(byId.get(b.strainId) ?? []), b]);
  const groups = [...byId.values()];
  return groups
    .map((group) => {
      const { strainId, strainName, breeder } = group[0];
      const isShared = groups.some(
        ([o]) => o.strainId !== strainId && o.strainName.toLowerCase() === strainName.toLowerCase(),
      );
      return {
        id: strainId,
        name: isShared ? `${strainName} (${breeder})` : strainName,
        batchIds: group.map((b) => b.id),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" }));
}

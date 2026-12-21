import type { Stage } from "./batch-status";

// What Harvest several (T91) does with each ticked batch. Used in the browser and on the server.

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

import type { PhenoSex } from "@/db/pheno-sex";
import { plantCountLabel } from "./batch-count";
import { isPutAway, isCurrent } from "./batch-status";
import { pollenMarks, type PollenMarks } from "./pollen";
import { byStage, usesZone } from "./room-groups";
import type { Herm } from "./sex-tags";
import { byDaysInStage, type GroupBatch } from "./stage-groups";

// What's in each zone right now, for the zone picker (T217). Plain functions, so they're tested without a browser.

/** A batch standing in a zone, with just what the picker shows and what pollenAhead goes by (T294). */
export type ZoneBatch = {
  id: string;
  strainName: string;
  phenoNumber: number;
  label: string;
  plantCount: number;
  isDried?: true;
} & PollenMarks;
/** One being moved or split. Its plants aren't in the zone yet. */
export type MovingBatch = Omit<ZoneBatch, "plantCount">;
/** The batches in each zone, by the zone's ID. A free zone isn't in it. */
export type ZoneUse = Record<string, ZoneBatch[]>;

type LoadedBatch = GroupBatch & {
  id: string;
  strainName: string;
  phenoNumber: number;
  label: string;
  plantCount: number;
  zoneId?: string | null;
  sex?: PhenoSex | null;
  herm?: Herm;
};

/**
 * What's in each zone now, by the same rule as Home by room (`usesZone`, T176): current batches with
 * plants left, dried ones too. In Home's order, so the one named first stays the same.
 */
export function zoneUse(batches: LoadedBatch[]): ZoneUse {
  const use: ZoneUse = {};
  const inZones = batches
    .filter((b) => isCurrent(b) && usesZone(b))
    .sort((a, b) => byStage(a, b) || byDaysInStage(a, b));
  for (const b of inZones) {
    (use[b.zoneId!] ??= []).push({
      id: b.id,
      strainName: b.strainName,
      phenoNumber: b.phenoNumber,
      label: b.label,
      plantCount: b.plantCount,
      ...(isPutAway(b.stage) && { isDried: true as const }),
      ...pollenMarks(b),
    });
  }
  return use;
}

/** How many of these zones nothing stands in. */
export function zoneSpace(zones: { id: string }[], use: ZoneUse) {
  return { zoneCount: zones.length, freeZones: zones.filter((z) => !use[z.id]).length };
}

/** "3 of 8 zones free", or "full" (T176). */
export function freeText({ zoneCount, freeZones }: { zoneCount: number; freeZones: number }): string {
  if (freeZones === 0) return "full";
  return `${freeZones} of ${zoneCount} ${zoneCount === 1 ? "zone" : "zones"} free`;
}

/** Everything in a zone, e.g. "Gelato #4 (6 plants), Wedding Cake #12 (1 plant, dried)", or "empty". */
export function inZoneText(batches: ZoneBatch[] = []): string {
  if (batches.length === 0) return "empty";
  return batches
    .map((b) => `${b.strainName} #${b.phenoNumber} (${plantCountLabel(b.plantCount)}${b.isDried ? ", put away" : ""})`)
    .join(", ");
}

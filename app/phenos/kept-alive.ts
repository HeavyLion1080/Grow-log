import { backupsOf, type BackupBatch } from "../hunts/hunt-checks";

export type AliveBatch = BackupBatch & { isAutoflower: boolean; isClone: boolean; isRooted: boolean };

/** What there is to grow it again from (T324): how many mothers and other plants not in flower, and in which rooms. */
export function backupText(phenoId: string, batches: (AliveBatch & { zoneId?: string })[], roomOf: ReadonlyMap<string, string>): { text?: string; isLast: boolean } {
  const alive = backupsOf({ id: "", phenoId }, batches);
  const count = (own: typeof alive) => own.reduce((n, b) => n + b.plantCount, 0);
  const mothers = count(alive.filter((b) => b.isMother));
  const clones = count(alive.filter((b) => !b.isMother && b.isClone));
  const others = count(alive) - mothers - clones;
  const rooms = [...new Set(alive.flatMap((b) => (b.zoneId && roomOf.get(b.zoneId)) ?? []))];
  const parts = [[mothers, "mother"], [clones, "clone"], [others, "plant"]] as const;
  const said = parts.filter(([n]) => n > 0).map(([n, one]) => `${n} ${n === 1 ? one : `${one}s`}`).join(", ");
  return { text: said ? `${said}${rooms.length > 0 ? ` in ${rooms.join(", ")}` : ""}` : undefined, isLast: count(alive) === 1 };
}

/**
 * Whether a pheno is still there to grow again (T309): a tag if it is, or a warning if it's at risk. A
 * plant in flower or in the dry doesn't keep it, and neither does a cut that isn't rooted yet.
 */
export function keptAlive(phenoId: string, batches: AliveBatch[]): { tag?: string; warning?: string } {
  const own = batches.filter((b) => b.phenoId === phenoId && b.plantCount > 0 && !b.isSplitUndone && !b.splitInto);
  // Its clones are as old as it is, so there's nothing to keep.
  if (batches.some((b) => b.phenoId === phenoId && b.isAutoflower)) return {};
  const alive = backupsOf({ id: "", phenoId }, own);
  if (alive.some((b) => b.isMother)) return { tag: "Mother growing" };
  if (alive.some((b) => b.isClone && (b.isRooted || b.stage === "Veg"))) return { tag: "Clone growing" };
  // Any plant that isn't put to flower is a backup (Abdul, Dec 28).
  if (alive.some((b) => b.stage === "Veg")) return { tag: "Growing in veg" };
  if (alive.some((b) => b.stage === "Clone")) return { warning: "Only clones that aren't rooted yet" };
  if (own.some((b) => b.isMother && b.stage === "Flower")) return { warning: "Its mother is in flower, and there's no other backup" };
  if (own.some((b) => b.stage === "Flower" || b.stage === "Seedling")) return { warning: "Growing, but no mother or clone to keep it" };
  return { warning: "Nothing of it is growing" };
}

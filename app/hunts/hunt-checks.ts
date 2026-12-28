import type { Stage } from "../batches/batch-status";

// The rules of a pheno hunt (T305): batches grown to find the best pheno. Used in the browser and on
// the server, and tested without either.

/** The database has the same limit (hunts_name_length). */
export const MAX_HUNT_NAME = 60;

/** Why a hunt's name can't be saved, or undefined if it can. */
export function huntNameError(name: string): string | undefined {
  if (!name) return "Give the hunt a name.";
  if (name.length > MAX_HUNT_NAME) return `A hunt's name can't be longer than ${MAX_HUNT_NAME} characters.`;
  return undefined;
}

/** What the "edited" event says when a batch goes in or out of a hunt. */
export function huntEditText({ from, to }: { from?: string; to?: string }): string {
  return to ? `Added to hunt "${to}".` : `Taken out of hunt "${from}".`;
}

/** What the "edited" event says when a batch becomes the hunt's control, or isn't any more. */
export function controlEditText(hunt: string, isControl: boolean): string {
  return isControl ? `Marked as a control in hunt "${hunt}".` : `No longer a control in hunt "${hunt}".`;
}

/** Asked once before a save that puts different strains in one hunt. Never a block. */
export function mixedStrainsQuestion(strainNames: string[]): string | undefined {
  const names = [...new Set(strainNames)].sort((a, b) => a.localeCompare(b));
  return names.length > 1 ? `This hunt will have ${names.length} strains in it: ${names.join(", ")}.` : undefined;
}

export type BackupBatch = {
  id: string;
  phenoId: string;
  stage?: Stage;
  plantCount: number;
  isMother: boolean;
  isSplitUndone: boolean;
  splitInto?: unknown;
};

/**
 * What still keeps a batch's pheno alive once that batch is chopped: other batches of clones, plants in veg outside
 * the hunt, and mothers that aren't in flower. A plant in veg in the hunt itself is flipped along with
 * the rest, so it's no backup unless it's a mother. Only a mother can be her own. `inHunt` has the IDs
 * of the hunt's batches.
 */
export function backupsOf<T extends BackupBatch>(
  batch: { id: string; phenoId: string },
  batches: T[],
  inHunt: ReadonlySet<string>,
): T[] {
  return batches.filter((b) => {
    if (b.id === batch.id && !b.isMother) return false;
    if (b.phenoId !== batch.phenoId || b.plantCount === 0 || b.isSplitUndone || b.splitInto) return false;
    if (b.stage === "Clone") return true;
    if (b.stage === "Veg") return b.isMother || !inHunt.has(b.id);
    return b.stage === "Seedling" && b.isMother;
  });
}

/**
 * True if a pheno has no backup now, but had one that died or was archived (T322). `lastStage` is the stage
 * without the archiving, so a plant that was archived after its harvest was never one.
 */
export function lostBackup(
  batch: { id: string; phenoId: string },
  batches: (BackupBatch & { lastStage?: Stage })[],
  inHunt: ReadonlySet<string>,
): boolean {
  if (backupsOf(batch, batches, inHunt).length > 0) return false;
  const gone = batches.filter((b) => b.stage === "Archived" || b.plantCount === 0);
  return backupsOf(batch, gone.map((b) => ({ ...b, stage: b.lastStage, plantCount: 1 })), inHunt).length > 0;
}

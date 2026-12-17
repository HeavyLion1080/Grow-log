// Shared by the keepers form (browser) and the server action. No server-only imports.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type KeeperChanges = { mark: string[]; unmark: string[] };

/**
 * The phenos whose keeper box the grower changed, from the ids the form sends. Only changed boxes
 * are sent, so a tick someone else changed on another pheno meanwhile is left alone.
 */
export function readKeeperChanges(rawMark: string[], rawUnmark: string[]): KeeperChanges | string {
  // Lowercase, so the same ID in other capitals counts as a duplicate.
  const mark = rawMark.map((id) => id.toLowerCase());
  const unmark = rawUnmark.map((id) => id.toLowerCase());
  const all = [...mark, ...unmark];
  if (all.length === 0) return "Nothing was changed.";
  if (!all.every((id) => UUID.test(id))) return "Unknown pheno.";
  if (new Set(all).size !== all.length) return "Each pheno can only be changed once.";
  return { mark, unmark };
}

/** What changed between the ticks the form opened with and the ticks it has now. */
export function keeperDiff(
  opened: { id: string; isKeeper: boolean }[],
  ticked: Set<string>,
): KeeperChanges {
  return {
    mark: opened.filter((p) => !p.isKeeper && ticked.has(p.id)).map((p) => p.id),
    unmark: opened.filter((p) => p.isKeeper && !ticked.has(p.id)).map((p) => p.id),
  };
}

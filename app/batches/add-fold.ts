/** The parts of the Batches page's link that filter its list, like `hasFilter` in batch-view.ts. */
const FILTERS = ["search", "strain", "stage", "room", "mothers", "keepers"];

/**
 * True if the Batches page opens with its add forms folded (T208): its link filters the list, so
 * the grower came for those batches. A `?pop=` link asks for Pop seeds and a `?cut=` link for Add batch,
 * so they never fold them.
 */
export function startsFolded(search: string): boolean {
  const params = new URLSearchParams(search);
  return !params.get("pop") && !params.get("cut") && FILTERS.some((name) => params.get(name));
}

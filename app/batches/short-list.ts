export const MAX_NAMES_SHOWN = 5;

/**
 * Splits a long list into the first few and the rest. Never hides just one, since "and 1 more"
 * takes as much room as the name.
 */
export function shortList<T>(items: T[]): { shown: T[]; hidden: T[] } {
  const isLong = items.length > MAX_NAMES_SHOWN + 1;
  const end = isLong ? MAX_NAMES_SHOWN : items.length;
  return { shown: items.slice(0, end), hidden: items.slice(end) };
}

/** Sorts names the way a grower reads them, so #2 comes before #10. */
export function byName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name, "en", { numeric: true });
}

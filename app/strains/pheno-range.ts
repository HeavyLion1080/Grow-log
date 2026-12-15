// Shared by the forms (browser) and the server actions. No server-only imports.

export const MAX_PHENOS_PER_ADD = 100;

/** Pheno numbers start, start+1, … for `count` phenos, or an error message. */
export function phenoRange(start: number, count: number): number[] | string {
  if (!Number.isInteger(start) || start < 1) {
    return "Starting number must be a whole number of 1 or more.";
  }
  if (!Number.isInteger(count) || count < 1 || count > MAX_PHENOS_PER_ADD) {
    return `Number of phenos must be between 1 and ${MAX_PHENOS_PER_ADD}.`;
  }
  return Array.from({ length: count }, (_, i) => start + i);
}

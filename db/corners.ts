// The corners of a plant's chart (T308) and how much each counts in Overall (T324). Plain constants, safe
// to import from client components (no Drizzle imports).

export const CORNERS = ["yield", "terps", "frost", "density", "stacking", "trim", "vigor", "smoothness", "potency"] as const;
export type Corner = (typeof CORNERS)[number];

/** Only the corners that don't count once: 0 is left out, 2 is double. */
export type CornerCounts = Partial<Record<Corner, 0 | 2>>;
export const countOf = (counts: CornerCounts, corner: Corner): 0 | 1 | 2 => counts[corner] ?? 1;

/** Reads the form's picks, or says what's wrong. */
export function readCorners(get: (name: string) => string): { counts: CornerCounts; error?: undefined } | { error: string } {
  const counts: CornerCounts = {};
  for (const corner of CORNERS) {
    const picked = get(corner);
    if (!["0", "1", "2"].includes(picked)) return { error: "Pick how much each corner counts." };
    if (picked !== "1") counts[corner] = picked === "0" ? 0 : 2;
  }
  return CORNERS.every((c) => counts[c] === 0) ? { error: "At least one corner has to count." } : { counts };
}

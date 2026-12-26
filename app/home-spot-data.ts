// What Home remembers of where the grower was when they opened a batch (T184). Shared by Home and
// the Home button. Plain functions, so they're tested without a browser.

export type HomeSpot = {
  /** Home's link, e.g. "/?then=strain", since another view has other levels. */
  href: string;
  batchId: string;
  /** Every level on the page, and whether it was open. */
  levels: Record<string, boolean>;
  /** The section and levels the batch was in, outermost first, for when it's no longer on Home. */
  path: string[];
};

/** What was saved, or undefined if there's nothing or it isn't readable. */
export function readSpot(saved: string | null): HomeSpot | undefined {
  try {
    const spot = JSON.parse(saved ?? "null");
    if (typeof spot?.href !== "string" || typeof spot.batchId !== "string") return undefined;
    if (typeof spot.levels !== "object" || !spot.levels || !Array.isArray(spot.path)) return undefined;
    return spot;
  } catch {
    return undefined;
  }
}

/** The batch a link opens, or undefined for any other link. */
export function batchIdIn(pathname: string): string | undefined {
  return /^\/batches\/([^/]+)$/.exec(pathname)?.[1];
}

/**
 * Whether a level opens on the way back, or undefined to leave it as it's drawn: a level that
 * wasn't there yet, or another view than the one that was saved.
 */
export function wasOpen(spot: HomeSpot, href: string, level: string): boolean | undefined {
  if (spot.href !== href || !Object.hasOwn(spot.levels, level)) return undefined;
  return spot.levels[level] === true;
}
